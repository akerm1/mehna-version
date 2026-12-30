// ============================================================================
// electron/server-store.js
// Node-side write-ahead log (WAL) store for the LAN server PC.
// Runs inside Electron main process (Node fs/crypto), no IndexedDB, no renderer.
// All committed sales + stock live here; clients only read/replicate.
// ============================================================================
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const WAL_FILE = 'sales.wal.jsonl';
const SNAPSHOT_FILE = 'stock.snapshot.json';
const BACKUP_DIR_NAME = 'backups';
const MAX_WAL_LINES_BEFORE_COMPACT = 5000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function uuidv4() {
    return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c =>
        (c ^ crypto.randomBytes(1)[0] & 15 >> c / 4).toString(16)
    );
}

function atomicWrite(filePath, content) {
    const tmp = filePath + '.partial';
    fs.writeFileSync(tmp, content, 'utf8');
    fs.renameSync(tmp, filePath);
}

function readJsonFile(filePath, fallback) {
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        return fallback;
    }
}

// ---------------------------------------------------------------------------
// ServerStore
// ---------------------------------------------------------------------------
class ServerStore {
    constructor(userDataDir) {
        this.userDataDir = userDataDir;
        this.walPath = path.join(userDataDir, WAL_FILE);
        this.snapshotPath = path.join(userDataDir, SNAPSHOT_FILE);
        this.backupDir = path.join(userDataDir, BACKUP_DIR_NAME);
        this.mutex = Promise.resolve();      // write serialization lock
        this.seq = 0;                        // monotonic receipt sequence
        this.clientSaleIndex = new Map();    // clientSaleId -> { saleId, receiptNo, duplicate }
        this.products = new Map();           // barcode -> product { barcode, name, price, stock, unit, ... }
        this.sales = new Map();              // saleId -> sale record
        this.initialized = false;
    }

    // ------------------------------------------------------------------
    // Init
    // ------------------------------------------------------------------
    async init() {
        try { fs.mkdirSync(this.backupDir, { recursive: true }); } catch (e) { /* ignore */ }
        await this._loadSnapshot();
        await this._replayWal();
        this.initialized = true;
        return { ok: true, productCount: this.products.size, saleCount: this.sales.size };
    }

    async _loadSnapshot() {
        const snap = readJsonFile(this.snapshotPath, null);
        if (snap && snap.products) {
            for (const p of snap.products) this.products.set(p.barcode, p);
            this.seq = snap.seq || 0;
        }
    }

    async _replayWal() {
        try {
            if (!fs.existsSync(this.walPath)) return;
            const data = fs.readFileSync(this.walPath, 'utf8');
            const lines = data.split('\n').filter(Boolean);
            for (const line of lines) {
                try {
                    const rec = JSON.parse(line);
                    if (rec.type === 'sale') {
                        this._applySaleRecord(rec);
                    } else if (rec.type === 'stock_set') {
                        const p = this.products.get(rec.barcode);
                        if (p) p.stock = rec.stock;
                    } else if (rec.type === 'void') {
                        const s = this.sales.get(rec.saleId);
                        if (s) s.voided = true;
                    }
                } catch (e) {
                    // truncated / corrupt last line (forced kill): stop replay,
                    // keep everything parsed so far. Do NOT crash.
                    break;
                }
            }
        } catch (e) {
            console.error('[server-store] WAL replay error:', e.message);
        }
    }

    _applySaleRecord(rec) {
        this.sales.set(rec.saleId, rec);
        if (rec.clientSaleId) this.clientSaleIndex.set(rec.clientSaleId, rec);
        // stock already decremented at commit time; snapshot reflects it
        this.seq = Math.max(this.seq, rec.seq || 0);
    }

    // ------------------------------------------------------------------
    // Products (loaded once from IndexedDB via IPC at server start)
    // ------------------------------------------------------------------
    setProducts(products) {
        this.products.clear();
        for (const p of products) {
            this.products.set(p.barcode, {
                barcode: p.barcode,
                name: p.name,
                price: p.price,
                stock: p.stock != null ? p.stock : 0,
                unit: p.unit || 'pièce',
                category: p.category || '',
            });
        }
        this._writeSnapshot();
    }

    getProduct(barcode) {
        return this.products.get(barcode) || null;
    }

    getAllProducts() {
        return Array.from(this.products.values());
    }

    // ------------------------------------------------------------------
    // Atomic stock check + decrement under mutex
    // ------------------------------------------------------------------
    async reserveStock(items, allowNegative) {
        // items: [{barcode, qty}]
        const release = await this._lock();
        try {
            for (const it of items) {
                const p = this.products.get(it.barcode);
                if (!p) throw new Error('PRODUCT_NOT_FOUND:' + it.barcode);
                const need = parseFloat(it.qty) || 0;
                if (p.stock < need && !allowNegative) {
                    throw { code: 'INSUFFICIENT_STOCK', barcode: it.barcode, available: p.stock, requested: need };
                }
            }
            // decrement
            const deducted = [];
            for (const it of items) {
                const p = this.products.get(it.barcode);
                const need = parseFloat(it.qty) || 0;
                p.stock = parseFloat((p.stock - need).toFixed(4));
                deducted.push({ barcode: it.barcode, qty: need, remaining: p.stock });
            }
            this._writeSnapshot();
            await this._appendWal({ type: 'stock_set', barcode: items[0].barcode, stock: this.products.get(items[0].barcode).stock });
            return { ok: true, deducted };
        } finally {
            release();
        }
    }

    // ------------------------------------------------------------------
    // Commit a sale (idempotent via clientSaleId)
    // ------------------------------------------------------------------
    async commitSale(sale) {
        // sale: { clientSaleId, terminalId, items, paymentMethod, amountPaid, timestamp, ... }
        if (!sale.clientSaleId) sale.clientSaleId = uuidv4();

        // Idempotency: already committed?
        const existing = this.clientSaleIndex.get(sale.clientSaleId);
        if (existing) {
            return { ok: true, duplicate: true, saleId: existing.saleId, receiptNo: existing.receiptNo };
        }

        const release = await this._lock();
        try {
            // double-check under lock
            const existing2 = this.clientSaleIndex.get(sale.clientSaleId);
            if (existing2) {
                return { ok: true, duplicate: true, saleId: existing2.saleId, receiptNo: existing2.receiptNo };
            }

            // Atomic stock check + decrement under the same lock
            const allowNegative = sale.allowNegativeStock === true;
            for (const it of sale.items) {
                const p = this.products.get(it.barcode);
                if (!p) throw new Error('PRODUCT_NOT_FOUND:' + it.barcode);
                const need = parseFloat(it.qty) || 0;
                if (p.stock < need && !allowNegative) {
                    throw { code: 'INSUFFICIENT_STOCK', barcode: it.barcode, available: p.stock, requested: need };
                }
            }
            const deducted = [];
            for (const it of sale.items) {
                const p = this.products.get(it.barcode);
                const need = parseFloat(it.qty) || 0;
                p.stock = parseFloat((p.stock - need).toFixed(4));
                deducted.push({ barcode: it.barcode, qty: need, remaining: p.stock });
            }
            this._writeSnapshot();

            this.seq += 1;
            const saleId = uuidv4();
            const receiptNo = (sale.terminalId || 'S1') + '-' + String(this.seq).padStart(6, '0');
            const now = sale.timestamp || new Date().toISOString();

            const record = {
                type: 'sale',
                saleId,
                clientSaleId: sale.clientSaleId,
                terminalId: sale.terminalId || 'S1',
                receiptNo,
                seq: this.seq,
                timestamp: now,
                items: sale.items,
                paymentMethod: sale.paymentMethod || 'especes',
                amountPaid: parseFloat(sale.amountPaid) || 0,
                grandTotal: parseFloat(sale.grandTotal) || 0,
                voided: false,
                createdAt: now,
            };

            this.sales.set(saleId, record);
            this.clientSaleIndex.set(sale.clientSaleId, record);
            await this._appendWal(record);
            this._writeSnapshot();

            return {
                ok: true,
                duplicate: false,
                saleId,
                receiptNo,
                stockDeducted: deducted,
                totals: {
                    subtotal: sale.subtotal || 0,
                    vat: sale.vat || 0,
                    discount: sale.discount || 0,
                    grandTotal: record.grandTotal,
                },
            };
        } finally {
            release();
        }
    }

    // ------------------------------------------------------------------
    // Void / refund
    // ------------------------------------------------------------------
    async voidSale(saleId, reason, operatorPinHash) {
        const release = await this._lock();
        try {
            const s = this.sales.get(saleId);
            if (!s) throw new Error('SALE_NOT_FOUND');
            if (s.voided) throw { code: 'ALREADY_VOIDED', saleId };
            s.voided = true;
            s.voidReason = reason;
            s.voidAt = new Date().toISOString();
            s.voidBy = operatorPinHash;
            await this._appendWal({ type: 'void', saleId, reason, voidedAt: s.voidAt });
            return { ok: true, voidedSaleId: saleId };
        } finally {
            release();
        }
    }

    // ------------------------------------------------------------------
    // Queries
    // ------------------------------------------------------------------
    getSale(saleId) {
        return this.sales.get(saleId) || null;
    }

    getSales(from, to) {
        const out = [];
        for (const s of this.sales.values()) {
            const ts = new Date(s.timestamp).getTime();
            if (from && ts < new Date(from).getTime()) continue;
            if (to && ts > new Date(to).getTime()) continue;
            out.push(s);
        }
        out.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
        return out;
    }

    getStock(barcode) {
        const p = this.products.get(barcode);
        return p ? { barcode, stock: p.stock } : null;
    }

    // ------------------------------------------------------------------
    // Internal: mutex (queue-based, serializes writes), WAL append, snapshot
    // ------------------------------------------------------------------
    _lock() {
        return new Promise((resolve) => {
            this._lockQueue = this._lockQueue || [];
            this._lockQueue.push(resolve);
            this._runLockNext();
        });
    }

    _runLockNext() {
        if (this._lockBusy || !this._lockQueue || this._lockQueue.length === 0) return;
        this._lockBusy = true;
        const resolve = this._lockQueue.shift();
        resolve(() => {
            this._lockBusy = false;
            this._runLockNext();
        });
    }

    _appendWal(record) {
        const line = JSON.stringify(record) + '\n';
        fs.appendFileSync(this.walPath, line, 'utf8');
    }

    _writeSnapshot() {
        const snap = {
            seq: this.seq,
            products: Array.from(this.products.values()),
            writtenAt: new Date().toISOString(),
        };
        atomicWrite(this.snapshotPath, JSON.stringify(snap, null, 2));
    }

    // ------------------------------------------------------------------
    // Backup (on shift close + interval)
    // ------------------------------------------------------------------
    async backupTo(destDir) {
        try {
            fs.mkdirSync(destDir, { recursive: true });
            const ts = new Date().toISOString().replace(/[:.]/g, '-');
            const snap = readJsonFile(this.snapshotPath, { products: [], seq: 0 });
            const walData = fs.existsSync(this.walPath) ? fs.readFileSync(this.walPath, 'utf8') : '';
            atomicWrite(path.join(destDir, 'stock.snapshot.' + ts + '.json'), JSON.stringify(snap, null, 2));
            atomicWrite(path.join(destDir, 'sales.wal.' + ts + '.jsonl'), walData);
            return { ok: true, dir: destDir };
        } catch (e) {
            return { ok: false, error: e.message };
        }
    }

    async autoBackup(intervalMs) {
        if (this._backupTimer) clearInterval(this._backupTimer);
        this._backupTimer = setInterval(async () => {
            try { await this.backupTo(this.backupDir); } catch (e) { console.error('[server-store] auto backup:', e.message); }
        }, intervalMs);
        // unref so it doesn't block process exit
        if (this._backupTimer && typeof this._backupTimer.unref === 'function') this._backupTimer.unref();
    }

    stop() {
        if (this._backupTimer) clearInterval(this._backupTimer);
    }
}

module.exports = { ServerStore };

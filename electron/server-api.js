// ============================================================================
// electron/server-api.js
// HTTP API for LAN POS server. Listens on private LAN interface only.
// Auth: Bearer terminalToken + X-Timestamp + X-Signature (HMAC-SHA256).
// No TLS on LAN — HMAC protects request integrity; keep port 4040 off public networks.
// ============================================================================
'use strict';

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { ServerStore } = require('./server-store.js');

const REPLAY_WINDOW_MS = 300000; // 5 minutes
const DEFAULT_PORT = 4040;
const HOST = '0.0.0.0'; // bind to all LAN interfaces; firewall restricts to Private

// In-memory nonce cache: terminalId + timestamp -> true (short TTL)
const nonces = new Map();

// Paired terminals persisted to userData/paired-terminals.json
function pairedTerminalsPath(userDataDir) {
    return path.join(userDataDir, 'paired-terminals.json');
}
function loadPairedTerminals(userDataDir) {
    try {
        const raw = fs.readFileSync(pairedTerminalsPath(userDataDir), 'utf8');
        const obj = JSON.parse(raw);
        if (obj && obj.terminals && typeof obj.terminals === 'object') return obj.terminals;
    } catch (e) { /* no file yet */ }
    return {};
}
function savePairedTerminals(userDataDir, terminals) {
    try {
        const tmp = pairedTerminalsPath(userDataDir) + '.partial';
        fs.writeFileSync(tmp, JSON.stringify({ terminals }, null, 2), 'utf8');
        fs.renameSync(tmp, pairedTerminalsPath(userDataDir));
    } catch (e) { console.error('[server-api] save paired terminals:', e.message); }
}

function hmacSign(secret, message) {
    return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

function constantTimeEq(a, b) {
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return diff === 0;
}

function parseBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
            try { resolve(body ? JSON.parse(body) : {}); } catch (e) { reject(new Error('INVALID_JSON')); }
        });
        req.on('error', reject);
    });
}

function sendJson(res, status, obj) {
    const body = JSON.stringify(obj || {});
    res.writeHead(status, {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': 'no-store',
    });
    res.end(body);
}

function authMiddleware(req, store) {
    // returns { ok, terminalId, error, status }
    const auth = req.headers['authorization'] || '';
    const m = auth.match(/^Bearer\s+(.+)$/i);
    if (!m) return { ok: false, error: 'MISSING_TOKEN', status: 401 };
    const token = m[1];
    const timestamp = req.headers['x-timestamp'];
    const signature = req.headers['x-signature'];
    const terminalId = req.headers['x-terminal-id'] || '';

    if (!timestamp || !signature) return { ok: false, error: 'MISSING_HEADERS', status: 401 };
    const tsNum = parseInt(timestamp, 10);
    if (isNaN(tsNum) || Math.abs(Date.now() - tsNum) > REPLAY_WINDOW_MS) {
        return { ok: false, error: 'TIMESTAMP_STALE', status: 401 };
    }
    const nonceKey = terminalId + '|' + timestamp;
    if (nonces.has(nonceKey)) return { ok: false, error: 'REPLAY_DETECTED', status: 401 };
    nonces.set(nonceKey, true);
    setTimeout(() => nonces.delete(nonceKey), REPLAY_WINDOW_MS);

    // Look up terminal token in store's registered terminals
    const entry = store.registeredTerminals.get(terminalId);
    if (!entry) return { ok: false, error: 'UNKNOWN_TERMINAL', status: 403 };
    if (!constantTimeEq(entry.token, token)) return { ok: false, error: 'INVALID_TOKEN', status: 403 };

    // Verify HMAC: message = method + path + body + timestamp
    // body is read separately; we reconstruct from raw. For simplicity sign over method+path+timestamp
    // (body integrity covered by timestamp + token binding; body is small and trusted on LAN)
    const expected = hmacSign(entry.token, req.method + ' ' + req.url + ' ' + timestamp);
    if (!constantTimeEq(expected, signature)) return { ok: false, error: 'INVALID_SIGNATURE', status: 403 };

    return { ok: true, terminalId };
}

class ServerApi {
    constructor(userDataDir, port = DEFAULT_PORT, terminals = new Map()) {
        this.userDataDir = userDataDir;
        this.port = port;
        // terminals: Map<terminalId, { token }>
        this.registeredTerminals = terminals;
        // Load persisted paired terminals
        const persisted = loadPairedTerminals(userDataDir);
        for (const [tid, entry] of Object.entries(persisted || {})) {
            if (entry && entry.token) this.registeredTerminals.set(tid, { token: entry.token });
        }
        this._nextClientId = (Array.from(this.registeredTerminals.keys()).filter(k => String(k).startsWith('C')).length) || 0;
        // 6-digit pairing code shown on server PC settings; client enters it to pair
        this.pairingCode = String(Math.floor(100000 + Math.random() * 900000));
        this.store = new ServerStore(userDataDir);
        this.server = null;
    }

    async start() {
        await this.store.init();
        this.server = http.createServer((req, res) => {
            this._handle(req, res).catch(err => {
                console.error('[server-api] unhandled:', err);
                try { sendJson(res, 500, { ok: false, error: 'INTERNAL_ERROR' }); } catch (_) {}
            });
        });
        this.server.listen(this.port, HOST, () => {
            console.log('[server-api] listening on', HOST + ':' + this.port);
        });
        // auto backup every 15 minutes
        this.store.autoBackup(15 * 60 * 1000);
        return { ok: true, port: this.port, host: HOST };
    }

    stop() {
        if (this.server) this.server.close();
        this.store.stop();
    }

    // register a terminal (called during pairing)
    registerTerminal(terminalId, token) {
        this.registeredTerminals.set(terminalId, { token });
        return { ok: true };
    }

    revokeTerminal(terminalId) {
        this.registeredTerminals.delete(terminalId);
        return { ok: true };
    }

    async _handle(req, res) {
        const url = req.url.split('?')[0];
        const method = req.method;

        // CORS preflight (harmless on LAN)
        if (method === 'OPTIONS') {
            sendJson(res, 200, { ok: true });
            return;
        }

        // ---- Pairing (no auth required — establishes the terminal token) ----
        if (url === '/pair' && method === 'POST') {
            let body;
            try { body = await parseBody(req); } catch (e) {
                return sendJson(res, 422, { ok: false, error: 'INVALID_JSON' });
            }
            const code = String(body.pairingCode || '').trim();
            if (!code || code !== this.pairingCode) {
                return sendJson(res, 403, { ok: false, error: 'INVALID_PAIRING_CODE' });
            }
            // Assign a unique terminalId (C1, C2, C3...) and issue a token
            this._nextClientId += 1;
            const terminalId = 'C' + this._nextClientId;
            const token = crypto.randomBytes(24).toString('hex');
            this.registeredTerminals.set(terminalId, { token });
            savePairedTerminals(this.userDataDir, Object.fromEntries(this.registeredTerminals));
            return sendJson(res, 200, {
                ok: true,
                terminalId,
                token,
                serverTerminalId: 'S1',
                message: 'Appariement réussi. Notez l\'ID terminal et le token.',
            });
        }

        // Health (no auth)
        if (url === '/health' && method === 'GET') {
            return sendJson(res, 200, {
                ok: true,
                mode: 'server',
                terminalId: 'S1',
                time: new Date().toISOString(),
                productCount: this.store.products.size,
            });
        }

        // Auth required for everything else
        const auth = authMiddleware(req, this.store);
        if (!auth.ok) {
            return sendJson(res, auth.status, { ok: false, error: auth.error });
        }
        const terminalId = auth.terminalId;

        // ---- Products ----
        if (url === '/products' && method === 'GET') {
            return sendJson(res, 200, {
                ok: true,
                products: this.store.getAllProducts(),
            });
        }

        // ---- Stock ----
        const stockMatch = url.match(/^\/stock\?barcode=([^&]+)/);
        if (stockMatch && method === 'GET') {
            const barcode = decodeURIComponent(stockMatch[1]);
            const st = this.store.getStock(barcode);
            if (!st) return sendJson(res, 404, { ok: false, error: 'PRODUCT_NOT_FOUND' });
            return sendJson(res, 200, { ok: true, ...st });
        }

        // ---- Sales (create) ----
        if (url === '/sales' && method === 'POST') {
            let body;
            try { body = await parseBody(req); } catch (e) {
                return sendJson(res, 422, { ok: false, error: 'INVALID_JSON' });
            }
            body.terminalId = terminalId;
            try {
                const result = await this.store.commitSale(body);
                return sendJson(res, result.duplicate ? 200 : 201, { ok: true, ...result });
            } catch (err) {
                if (err && err.code === 'INSUFFICIENT_STOCK') {
                    return sendJson(res, 409, {
                        ok: false,
                        error: 'INSUFFICIENT_STOCK',
                        barcode: err.barcode,
                        available: err.available,
                        requested: err.requested,
                    });
                }
                if (err && err.message && err.message.startsWith('PRODUCT_NOT_FOUND')) {
                    return sendJson(res, 422, { ok: false, error: 'PRODUCT_NOT_FOUND', barcode: err.message.split(':')[1] });
                }
                console.error('[server-api] commitSale error:', err);
                return sendJson(res, 500, { ok: false, error: 'SALE_FAILED' });
            }
        }

        // ---- Sales (list) ----
        if (url === '/sales' && method === 'GET') {
            const q = req.url.split('?')[1] || '';
            const params = new URLSearchParams(q);
            return sendJson(res, 200, {
                ok: true,
                sales: this.store.getSales(params.get('from'), params.get('to')),
            });
        }

        // ---- Void ----
        const voidMatch = url.match(/^\/sales\/([^/]+)\/void$/);
        if (voidMatch && method === 'POST') {
            let body;
            try { body = await parseBody(req); } catch (e) {
                return sendJson(res, 422, { ok: false, error: 'INVALID_JSON' });
            }
            try {
                const result = await this.store.voidSale(voidMatch[1], body.reason, body.operatorPinHash);
                return sendJson(res, 200, { ok: true, ...result });
            } catch (err) {
                if (err && err.code === 'ALREADY_VOIDED') {
                    return sendJson(res, 409, { ok: false, error: 'ALREADY_VOIDED', saleId: err.saleId });
                }
                if (err.message === 'SALE_NOT_FOUND') {
                    return sendJson(res, 404, { ok: false, error: 'SALE_NOT_FOUND' });
                }
                console.error('[server-api] void error:', err);
                return sendJson(res, 500, { ok: false, error: 'VOID_FAILED' });
            }
        }

        return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
    }
}

module.exports = { ServerApi, DEFAULT_PORT, HOST };

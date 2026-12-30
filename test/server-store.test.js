// ============================================================================
// Unit tests for electron/server-store.js
// Run: node test/server-store.test.js
// Covers: (a) concurrent last-unit sale, (b) duplicate clientSaleId retry,
// (c) truncated WAL recovery after forced kill.
// ============================================================================
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { ServerStore } = require('../electron/server-store.js');

let failures = 0;
function assert(cond, msg) {
    if (!cond) { failures++; console.log('FAIL:', msg); }
    else console.log('  ok:', msg);
}
function assertEqual(a, b, msg) {
    if (a !== b) { failures++; console.log('FAIL:', msg, 'expected', b, 'got', a); }
    else console.log('  ok:', msg);
}

async function makeStore(dir) {
    const s = new ServerStore(dir);
    await s.init();
    s.setProducts([
        { barcode: 'LAST-1', name: 'Dernière unité', price: 100, stock: 1, unit: 'pièce' },
        { barcode: 'PLENTY', name: 'Stock abondant', price: 50, stock: 100, unit: 'pièce' },
    ]);
    return s;
}

async function testConcurrentLastUnit() {
    console.log('\n--- Test (a): concurrent last-unit sale ---');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
    const s = await makeStore(dir);

    // Two concurrent sales for the single last unit
    const p1 = s.commitSale({
        clientSaleId: 'c1', terminalId: 'C1', items: [{ barcode: 'LAST-1', qty: 1 }],
        paymentMethod: 'especes', amountPaid: 100, grandTotal: 100,
    }).then(r => ({ ok: true, r })).catch(e => ({ ok: false, err: e }));
    const p2 = s.commitSale({
        clientSaleId: 'c2', terminalId: 'C2', items: [{ barcode: 'LAST-1', qty: 1 }],
        paymentMethod: 'especes', amountPaid: 100, grandTotal: 100,
    }).then(r => ({ ok: true, r })).catch(e => ({ ok: false, err: e }));
    const [r1, r2] = await Promise.all([p1, p2]);

    const committed = [r1, r2].filter(x => x.ok && x.r && x.r.ok && !x.r.duplicate).length;
    const rejected = [r1, r2].filter(x => !x.ok || (x.r && (!x.r.ok || x.r.duplicate))).length;
    assert(committed === 1, 'exactly one sale committed (got ' + committed + ')');
    assert(rejected === 1, 'exactly one rejected/duplicate (got ' + rejected + ')');

    const okResult = [r1, r2].find(x => x.ok && x.r && x.r.ok);
    const p = s.getProduct('LAST-1');
    assertEqual(p.stock, 0, 'stock is 0 after sale (got ' + p.stock + ')');

    // cleanup
    fs.rmSync(dir, { recursive: true, force: true });
}

async function testDuplicateClientSaleId() {
    console.log('\n--- Test (b): duplicate clientSaleId retry ---');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
    const s = await makeStore(dir);

    const r1 = await s.commitSale({
        clientSaleId: 'dup-1', terminalId: 'C1', items: [{ barcode: 'PLENTY', qty: 2 }],
        paymentMethod: 'especes', amountPaid: 100, grandTotal: 100,
    });
    assert(r1.ok && !r1.duplicate, 'first sale committed');
    assertEqual(r1.stockDeducted[0].remaining, 98, 'stock decremented to 98 (got ' + r1.stockDeducted[0].remaining + ')');

    // Retry same clientSaleId (simulates network timeout retry)
    const r2 = await s.commitSale({
        clientSaleId: 'dup-1', terminalId: 'C1', items: [{ barcode: 'PLENTY', qty: 2 }],
        paymentMethod: 'especes', amountPaid: 100, grandTotal: 100,
    });
    assert(r2.ok && r2.duplicate, 'duplicate returns existing receipt');
    assertEqual(r2.saleId, r1.saleId, 'same saleId returned');

    // Stock must NOT be decremented again
    const p = s.getProduct('PLENTY');
    assertEqual(p.stock, 98, 'stock still 98 (no double deduct, got ' + p.stock + ')');

    fs.rmSync(dir, { recursive: true, force: true });
}

async function testTruncatedWalRecovery() {
    console.log('\n--- Test (c): truncated WAL recovery ---');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-test-'));
    const s = await makeStore(dir);

    // Commit two sales
    const r1 = await s.commitSale({
        clientSaleId: 'rec-1', terminalId: 'C1', items: [{ barcode: 'PLENTY', qty: 1 }],
        paymentMethod: 'especes', amountPaid: 50, grandTotal: 50,
    });
    const r2 = await s.commitSale({
        clientSaleId: 'rec-2', terminalId: 'C2', items: [{ barcode: 'PLENTY', qty: 1 }],
        paymentMethod: 'especes', amountPaid: 50, grandTotal: 50,
    });
    assert(r1.ok && r2.ok, 'two sales committed');

    // Simulate forced kill: truncate the last line of the WAL (corrupt tail)
    const walPath = path.join(dir, 'sales.wal.jsonl');
    let walData = fs.readFileSync(walPath, 'utf8');
    const lines = walData.split('\n').filter(Boolean);
    // Write back all but the last line, plus a truncated partial line
    fs.writeFileSync(walPath, lines.slice(0, -1).join('\n') + '\n' + '{ "type": "sale", "saleId": "trunc', 'utf8');

    // Create a new store (simulates server restart after crash)
    const s2 = new ServerStore(dir);
    await s2.init();

    // Should not crash, first sale recovered, truncated line skipped
    const sale1 = s2.getSale(r1.saleId);
    assert(!!sale1, 'first sale recovered after truncated WAL');
    // seq should be at least 1 (from recovered sale)
    assert(s2.seq >= 1, 'seq preserved after recovery (got ' + s2.seq + ')');

    fs.rmSync(dir, { recursive: true, force: true });
}

async function main() {
    await testConcurrentLastUnit();
    await testDuplicateClientSaleId();
    await testTruncatedWalRecovery();
    console.log('\n========================================');
    if (failures === 0) {
        console.log('ALL TESTS PASSED');
        process.exit(0);
    } else {
        console.log(failures + ' TEST(S) FAILED');
        process.exit(1);
    }
}

main().catch(e => { console.error('Test runner error:', e); process.exit(2); });

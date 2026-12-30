// ============================================================
// QUICK BOXES TEST HARNESS
// Runs in the same shared sandbox as verify.js,
// but asserts quick-boxes rendering behaviour.
// Usage: node tools/test-quick-boxes.js
// ============================================================
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const DIR = process.cwd();
const JS_DIR = path.join(DIR, 'js');
const HTML = path.join(DIR, 'index.html');

// ---- Expected script list from index.html (same as verify.js) ----
function readScriptTags() {
  if (!fs.existsSync(HTML)) { console.error('index.html not found'); process.exit(1); }
  const html = fs.readFileSync(HTML, 'utf8');
  const tags = [];
  for (const m of html.matchAll(/<script src="(js\/[^"?]+)/g)) tags.push(m[1]);
  return tags;
}

// ---- DOM / sandbox stubs (identical to verify.js) ----
function makeClassList() {
  const set = new Set();
  return { add: (...c) => c.forEach(x => set.add(x)),
           remove: (...c) => c.forEach(x => set.delete(x)),
           toggle: (c, force) => { if (force === undefined) { set.has(c) ? set.delete(c) : set.add(c); } else { force ? set.add(c) : set.delete(c); } },
           contains: c => set.has(c) };
}

function makeElement(id) {
  const el = {
    id, tagName: 'DIV', value: '', textContent: '', innerHTML: '', dataset: {},
    style: { setProperty() {}, display: '', background: '', color: '', cssText: '' },
    classList: makeClassList(),
    children: [], parentNode: null, _listeners: {},
    setAttribute(k, v) { el[k] = v; },
    getAttribute(k) { return el[k]; },
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    removeChild(c) { el.children = el.children.filter(x => x !== c); return c; },
    replaceChild(n, o) { el.children = el.children.map(x => x === o ? n : x); n.parentNode = el; return o; },
    insertBefore(n, r) { el.children.push(n); n.parentNode = el; return n; },
    addEventListener(t, fn) { (el._listeners[t] = el._listeners[t] || []).push(fn); },
    removeEventListener() {}, dispatchEvent() { return true; },
    cloneNode() { return makeElement(el.id); }, remove() { el.parentNode = null; },
    querySelector() { return null; }, querySelectorAll() { return []; },
    contains() { return false; }, focus() {}, select() {}, blur() {},
    scrollIntoView() {}, click() {},
    closest() { return null; }, requestFullscreen() {},
    set selectionStart(v) { }, get selectionStart() { return 0; },
    set selectionEnd(v) { }, get selectionEnd() { return 0; },
  };
  return el;
}

function makeStorage() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null),
           setItem: (k, v) => { m[k] = String(v); },
           removeItem: k => { delete m[k]; }, clear: () => { for (const k of Object.keys(m)) delete m[k]; } };
}

function makeSandbox() {
  const elements = {};
  const documentStub = {
    readyState: 'loading', hidden: false, head: makeElement('head'),
    body: makeElement('body'),
    documentElement: { style: { setProperty() {} }, classList: makeClassList() },
    _listeners: {}, addEventListener(t, fn) { (documentStub._listeners[t] = documentStub._listeners[t] || []).push(fn); },
    removeEventListener() {}, getElementById(id) { if (!elements[id]) elements[id] = makeElement(id); return elements[id]; },
    querySelector(sel) { return elements[sel] || null; },
    querySelectorAll() { return []; },
    createElement(tag) { const el = makeElement(tag); el.tagName = tag.toUpperCase(); return el; },
    createTextNode(t) { return { textContent: t }; },
    createEvent() { return { dataTransfer: null }; },
    execCommand() {},
  };
  const windowStub = {
    document: documentStub, addEventListener() {}, removeEventListener() {},
    devicePixelRatio: 1, getComputedStyle() { return { getPropertyValue: () => '' }; },
    innerWidth: 1024, innerHeight: 768, location: { href: '' },
    localStorage: makeStorage(), sessionStorage: makeStorage(),
    requestAnimationFrame: cb => setTimeout(cb, 0),
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    Blob: function () {}, FileReader: function () { this.readAsDataURL = () => {}; this.readAsText = () => {}; },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  windowStub.window = windowStub;
  // ——— index.html globals we need before the module scripts load ———
  windowStub.dbGetAll = async () => [];   // minimal stub
  windowStub.dbGet = async (store, key) => key ? null : null;
  windowStub.showToast = (msg, type) => { console.log('toast:', msg, type); };
  windowStub.playScan = () => {};
  windowStub.playSuccess = () => {};
  windowStub.playError = () => {};
  windowStub.playWarning = () => {};
  windowStub.t = function(k) { return k; }; // i18n fallback
  windowStub.formatPrice = (p) => (p || 0) + ' DA';
  windowStub.escapeHtml = (s) => s;
  windowStub.getCurrency = () => 'DA';
  windowStub.lockFocus = () => {};
  // ————————————————————————————————————————————————————————————
  const sandbox = { window: windowStub, document: documentStub,
    navigator: { userAgent: 'smoke', storage: { estimate: async () => ({ usage: 0, quota: 0 }) } },
    console, setTimeout, clearTimeout, setInterval, clearInterval,
    Date, Math, JSON, Object, Array, String, Number, Boolean,
    parseInt, parseFloat, isNaN, isFinite, Promise, Map, Set, RegExp, Error, Event: function () {},
    Symbol, Proxy, Reflect,
    TextEncoder: function () { this.encode = s => { const b = []; for (let i = 0; s.length; i++) b.push(s.charCodeAt(i) & 0xff); return b; }; },
    TextDecoder: function () {}, Uint8Array, Float32Array, ArrayBuffer,
    requestAnimationFrame: cb => setTimeout(cb, 0),
    performance: { now: () => Date.now(), mark() {}, measure() {} },
    location: { href: '' }, queueMicrotask: fn => Promise.resolve().then(fn),
    localStorage: windowStub.localStorage, sessionStorage: windowStub.sessionStorage,
    crypto: { getRandomValues: arr => { for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256); return arr; } },
    AudioContext: function () {
      return { state: 'running', currentTime: 0, destination: {},
        createOscillator: () => ({ type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }),
        createGain: () => ({ gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
      };
    },
    indexedDB: { open() { const req = {}; req.onsuccess = null; req.onerror = null; req.onupgradeneeded = null; setTimeout(() => { if (typeof req.onsuccess === 'function') req.onsuccess(); }, 0); return req; } },
  };
  sandbox.globalThis = sandbox; sandbox.self = sandbox; sandbox.top = sandbox;
  sandbox.window = windowStub; sandbox.document = documentStub;
  sandbox.localStorage = windowStub.localStorage;
  sandbox.sessionStorage = windowStub.sessionStorage;
  return sandbox;
}

// ---- Quick-boxes-specific assertions ----
function dumpRow(ctx) {
  const row = ctx.window.document.getElementById('quick-boxes-row');
  if (!row) return '❌ no #quick-boxes-row';
  return row.innerHTML || '❌ empty innerHTML';
}

// ---- Test: classic mode (quickBoxesModern = false) ----
async function testClassicMode(ctx) {
  console.log('  test: classic mode (modern off)');
  // Set up: modern off, legacy display 'all'
  ctx.window._productsCache = [];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: false,
    quickBoxesDisplay: 'all',
    quickBoxesShowImage: undefined,
    quickBoxesShowName: undefined,
    quickBoxesShowPrice: undefined,
  };
  // Run render
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('  debug: row tagName:', row.tagName, 'hasAttribute data-index:', row.dataset ? 'yes' : 'no');
  console.log('  debug: row innerHTML length:', html.length, 'first 20:', html.substring(0,20));
  console.log('  debug: row innerHTML start:', html.substring(0, min(50, html.length)));
  console.log('  test: classic mode (modern off)');

// ---- Test: modern mode with all parts (image+name+price) ----
async function testModernAllParts(ctx) {
  console.log('  test: modern mode all parts (image+name+price)');
  ctx.window._productsCache = [];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: true,
    quickBoxesShowImage: true,
    quickBoxesShowName: true,
    quickBoxesShowPrice: true,
  };
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('    row HTML (first 300):', html.substring(0,300) + (html.length>300?'...':''));
  const hasImage = /quick-box-img/.test(html);
  const hasName = /quick-box-name/.test(html);
  const hasPrice = /quick-box-price/.test(html);
  const hasPartI = /data-parts="i"/.test(html);
  if (!hasImage) { console.log('    FAIL: no image in modern tile'); return false; }
  if (!hasName) { console.log('    FAIL: no name in modern tile'); return false; }
  if (!hasPrice) { console.log('    FAIL: no price in modern tile'); return false; }
  if (!hasPartI) { console.log('    FAIL: missing data-parts="i"'); return false; }
  console.log('    PASS: modern all-parts tile renders image+name+price');
  return true;
}

// ---- Test: modern mode image+price only (name off) ----
async function testModernImagePrice(ctx) {
  console.log('  test: modern image+price only');
  ctx.window._productsCache = [];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: true,
    quickBoxesShowImage: true,
    quickBoxesShowName: false,
    quickBoxesShowPrice: true,
  };
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('    row HTML (first 300):', html.substring(0,300) + (html.length>300?'...':''));
  const hasImage = /quick-box-img/.test(html);
  const hasPrice = /quick-box-price/.test(html);
  const noName = !/quick-box-name/.test(html);
  const hasPartIp = /data-parts="ip"/.test(html);
  if (!hasImage) { console.log('    FAIL: no image'); return false; }
  if (!hasPrice) { console.log('    FAIL: no price'); return false; }
  if (!noName) { console.log('    FAIL: name should be hidden'); return false; }
  if (!hasPartIp) { console.log('    FAIL: missing data-parts="ip"'); return false; }
  console.log('    PASS: modern image+price only');
  return true;
}

// ---- Test: none-selected fallback (all parts off → name forced on) ----
async function testNoneSelectedFallback(ctx) {
  console.log('  test: none-selected fallback (name forced on)');
  ctx.window._productsCache = [];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: true,
    quickBoxesShowImage: false,
    quickBoxesShowName: false,
    quickBoxesShowPrice: false,
  };
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('    row HTML (first 300):', html.substring(0,300) + (html.length>300?'...':''));
  // Guard should force name on
  const hasName = /quick-box-name/.test(html);
  if (!hasName) { console.log('    FAIL: name should be forced on when all parts off'); return false; }
  console.log('    PASS: name forced on when all parts off');
  return true;
}

// ---- Test: out-of-stock tile ----
async function testOutOfStock(ctx) {
  console.log('  test: out-of-stock tile');
  // Simulate a product with stock = 0
  ctx.window._productsCache = [{ barcode: 'TEST001', name: 'Test Product', price: 100, stock: 0 }];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: true,
    quickBoxesShowImage: true,
    quickBoxesShowName: true,
    quickBoxesShowPrice: true,
  };
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('    row HTML (first 300):', html.substring(0,300) + (html.length>300?'...':''));
  const hasOutClass = /is-out/.test(html);
  const hasOutText = /Rupture/.test(html) || /outOfStock/.test(html) || /Rupture/.test(html);
  if (!hasOutClass) { console.log('    FAIL: no .is-out class'); return false; }
  console.log('    PASS: out-of-stock tile shows');
  return true;
}

// ---- Test: empty tile (data-action="assign") ----
async function testEmptyTile(ctx) {
  console.log('  test: empty tile (data-action="assign")');
  ctx.window._productsCache = [];
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: true,
    quickBoxesShowImage: true,
    quickBoxesShowName: true,
    quickBoxesShowPrice: true,
  };
  await ctx.window.renderQuickBoxes ? ctx.window.renderQuickBoxes() : console.log('    renderQuickBoxes not available');
  const html = dumpRow(ctx);
  console.log('    row HTML (first 500):', html.substring(0,500) + (html.length>500?'...':''));
  const hasAssign = /data-action="assign"/.test(html);
  const hasEmpty = /quick-box-empty/.test(html);
  if (!hasAssign) { console.log('    FAIL: no data-action="assign" on empty tile'); return false; }
  if (!hasEmpty) { console.log('    FAIL: no quick-box-empty class'); return false; }
  console.log('    PASS: empty tile with assign action');
  return true;
}

// ---- Test: legacy quickBoxesDisplay migration ----
async function testLegacyMigration(ctx) {
  console.log('  test: legacy quickBoxesDisplay migration');
  ctx.window._productsCache = [];
  // Start with legacy mode 'image_only'
  ctx.settings = {
    quickBoxesEnabled: true,
    quickBoxesModern: false,  // classic mode
    quickBoxesDisplay: 'image_only',  // legacy string
    quickBoxesShowImage: undefined,
    quickBoxesShowName: undefined,
    quickBoxesShowPrice: undefined,
  };
  // After getQuickBoxesParts migration, should have image:true, name:false, price:false
  const parts = ctx.window.getQuickBoxesParts ? await ctx.window.getQuickBoxesParts() : {};
  console.log('    legacy parts:', JSON.stringify(parts));
  if (parts.image !== true || parts.name !== false || parts.price !== false) {
    console.log('    FAIL: legacy migration failed');
    return false;
  }
  // Also check getQuickBoxesDisplayMode returns correct key
  const mode = ctx.window.getQuickBoxesDisplayMode ? await ctx.window.getQuickBoxesDisplayMode() : 'all';
  if (mode !== 'image_only') {
    console.log('    FAIL: getQuickBoxesDisplayMode should return "image_only"');
    return false;
  }
  console.log('    PASS: legacy migration works');
  return true;
}

// ---- MAIN ----
async function main() {
  console.log('Quick Boxes Test Harness');
  console.log('========================\n');

  const scripts = readScriptTags();
  console.log('Indexed scripts:', scripts.length);

  // 1. Syntax check on quick-boxes.js (already done by verify.js, but re-check)
  console.log('\n[1/4] Syntax check quick-boxes.js');
  try {
    new (require('vm').Script)(fs.readFileSync(path.join(JS_DIR, 'cart/quick-boxes.js'), 'utf8'), { filename: 'quick-boxes.js' });
    console.log('  ok quick-boxes.js parses cleanly');
  } catch (e) {
    console.log('  FAIL quick-boxes.js syntax:', e.message);
  }

  // 2. Load-order cross-check (already done by verify.js)
  console.log('\n[2/4] Load-order cross-check');
  for (const s of scripts) {
    if (!fs.existsSync(path.join(DIR, s))) console.log('  FAIL missing:', s);
  }
  console.log('  ok all scripts exist');

  // 3. Shared-context load + quick-boxes tests
  console.log('\n[3/4] Shared-context load + quick-boxes assertions');
  const sandbox = makeSandbox();
  const ctx = vm.createContext(sandbox);  // proper vm.Context

  // Load scripts in index.html order
  for (const s of scripts) {
    const file = path.join(DIR, s);
    if (!fs.existsSync(file)) { console.log('  SKIP', s, 'not found'); continue; }
    try {
      vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: s });
    } catch (e) {
      console.log('  FAIL loading', s, ':', e.message);
    }
  }

  // Init quick boxes (sets up DOM + click listener, then renders)
  if (ctx.window.initQuickBoxes) {
    ctx.window.initQuickBoxes();
    await new Promise(r => setTimeout(r, 50));
  }

  // Now run the quick-boxes tests (shared context still alive)
  const results = [];
  results.push(await testClassicMode(ctx));
  results.push(await testModernAllParts(ctx));
  results.push(await testModernImagePrice(ctx));
  results.push(await testNoneSelectedFallback(ctx));
  results.push(await testOutOfStock(ctx));
  results.push(await testEmptyTile(ctx));
  results.push(await testLegacyMigration(ctx));

  // 4. Summary
  console.log('\n[4/4] Summary');
  const passed = results.filter(r => r).length;
  const total = results.length;
  console.log(`Results: ${passed}/${total} tests passed`);
  if (passed === total) {
    console.log('ALL QUICK BOXES TESTS PASSED');
    process.exit(0);
  } else {
    console.log('SOME QUICK BOXES TESTS FAILED');
    process.exit(1);
  }
}

main().catch(e => { console.error('Unhandled:', e); process.exit(1); });
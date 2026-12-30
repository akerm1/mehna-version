// Step 4: load the OBFUSCATED app from release/win-unpacked/resources/app.asar
// in a vm sandbox, then run applyStructure() + switchView('checkout') in both
// visual OFF and ON modes. Run AFTER `npm run dist`.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const asar = require('@electron/asar');

const asarPath = 'C:\\Users\\aker\\AppData\\Local\\Temp\\pos-release_1797952560382\\win-unpacked\\resources\\app.asar';
if (!fs.existsSync(asarPath)) {
  console.error('app.asar not found:', asarPath, '— run npm run dist first');
  process.exit(1);
}
const indexHtml = asar.extractFile(asarPath, 'index.html').toString('utf8');
const scripts = [...indexHtml.matchAll(/<script src="(js\/[^"]+)">/g)].map(m => m[1].replace(/\//g, '\\'));
console.log('app.asar OK —', scripts.length, 'script tags in packaged index.html');

// ---- sandbox (mirrors tools/verify.js stubs) ----
function makeClassList() {
  const set = new Set();
  return {
    add: (...c) => c.forEach(x => set.add(x)),
    remove: (...c) => c.forEach(x => set.delete(x)),
    toggle: (c, force) => {
      if (force === undefined) { set.has(c) ? set.delete(c) : set.add(c); }
      else { force ? set.add(c) : set.delete(c); }
    },
    contains: c => set.has(c),
  };
}

function makeElement(id) {
  const el = {
    id, tagName: 'DIV', value: '', textContent: '', innerHTML: '', dataset: {},
    style: { setProperty() {}, display: '', background: '', color: '', cssText: '' },
    classList: makeClassList(), children: [], parentNode: null, _listeners: {},
    setAttribute(k, v) { el[k] = v; },
    getAttribute(k) { return el[k]; },
    removeAttribute(k) { delete el[k]; },
    appendChild(c) { el.children.push(c); c.parentNode = el; return c; },
    removeChild(c) { el.children = el.children.filter(x => x !== c); return c; },
    replaceChild(n, o) { el.children = el.children.map(x => x === o ? n : x); n.parentNode = el; return o; },
    insertBefore(n) { el.children.push(n); n.parentNode = el; return n; },
    addEventListener(t, fn) { (el._listeners[t] = el._listeners[t] || []).push(fn); },
    removeEventListener() {},
    dispatchEvent() { return true; },
    cloneNode() { return makeElement(el.id); },
    remove() { el.parentNode = null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    contains() { return false; },
    focus() {}, select() {}, blur() {}, scrollIntoView() {}, click() {},
    closest() { return null; },
    requestFullscreen() {},
    set selectionStart(v) {}, get selectionStart() { return 0; },
    set selectionEnd(v) {}, get selectionEnd() { return 0; },
  };
  return el;
}

function makeStorage() {
  const m = {};
  return {
    getItem: k => (k in m ? m[k] : null),
    setItem: (k, v) => { m[k] = String(v); },
    removeItem: k => { delete m[k]; },
    clear: () => { for (const k of Object.keys(m)) delete m[k]; },
  };
}

const elements = {};
const documentStub = {
  readyState: 'loading',
  hidden: false,
  head: makeElement('head'),
  body: makeElement('body'),
  documentElement: { style: { setProperty() {} }, classList: makeClassList() },
  _listeners: {},
  addEventListener(t, fn) { (documentStub._listeners[t] = documentStub._listeners[t] || []).push(fn); },
  removeEventListener() {},
  getElementById(id) { if (!elements[id]) elements[id] = makeElement(id); return elements[id]; },
  querySelector(sel) { return elements[sel] || null; },
  querySelectorAll() { return []; },
  createElement(tag) { const el = makeElement(tag); el.tagName = tag.toUpperCase(); return el; },
  createTextNode(t) { return { textContent: t }; },
  createEvent() { return { dataTransfer: null }; },
  execCommand() {},
};

const windowStub = {
  document: documentStub,
  addEventListener() {},
  removeEventListener() {},
  devicePixelRatio: 1,
  getComputedStyle() { return { getPropertyValue: () => '' }; },
  innerWidth: 1024,
  innerHeight: 768,
  location: { href: '' },
  localStorage: makeStorage(),
  sessionStorage: makeStorage(),
  requestAnimationFrame: cb => setTimeout(cb, 0),
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  Blob: function () {},
  FileReader: function () { this.readAsDataURL = () => {}; this.readAsText = () => {}; },
  matchMedia: () => ({ matches: false, addEventListener() {} }),
};
windowStub.window = windowStub;

const settings = {
  visualCheckoutEnabled: false,
  visualCheckoutProducts: 'category',
  visualCheckoutTileSize: 'medium',
  structure: 'default',
  language: 'fr',
  currency: 'DA',
  vatRate: 19,
  lowStockThreshold: 5,
  shopName: '',
  quickBoxesEnabled: true,
  compactModeEnabled: false,
  showIconsEnabled: true,
  helpIconsEnabled: true,
  cashSessionEnabled: true,
  animationsEnabled: true,
  highContrastEnabled: false,
  darkModeEnabled: false,
  soundEnabled: true,
  vibrationEnabled: false,
  autoFocusScannerEnabled: true,
  autoAddQtyEnabled: true,
  confirmClearEnabled: false,
  askCustomerEnabled: false,
  quickCustomerEnabled: false,
  trackBatchesEnabled: false,
  autoBarcodeEnabled: false,
  inventoryAutoSaveEnabled: false,
  printAutoEnabled: true,
  printLogoEnabled: false,
  printQREnabled: true,
  printVATDetailsEnabled: false,
  printTwoCopies: false,
  autoBackupEnabled: true,
  autoBackupPath: '',
  cloudBackupEnabled: false,
  autoUpdateEnabled: true,
  advancedReportingEnabled: true,
  fontSize: 'medium',
  density: 'compact',
  defaultPayment: 'cash',
  rounding: 'none',
  quickCustomerName: 'Client rapide',
  negativeStock: 'allow',
  defaultUnit: 'pièce',
  inventoryInterval: 5,
  receiptHeader: '',
  receiptFooter: '',
  printerType: 'thermal',
  printerWidth: '80',
  hourlyExportEnabled: false,
  hourlyExportPath: '',
  hourlyExportMinutes: 60,
  hourlyExportRetention: 30,
  updateCheckEnabled: true,
  updateRepoOwner: '',
  updateRepo: '',
  telegramEnabled: false,
  telegramToken: '',
  telegramChatId: '',
  telegramOnClose: true,
  telegramIntervalMinutes: 60,
  allowDecimals: true,
  skipLoginEnabled: false,
  scannerPrefixes: '\x1d,\x1e,\x1f,]C1,]C0,]E0,P',
  scannerTerminalSuffix: 'auto',
  scannerTimeout: 120,
  returnsEnabled: true,
  returnsReceiptEnabled: true,
  returnsPermissionEnabled: true,
};

const sandbox = {
  window: windowStub,
  document: documentStub,
  navigator: { userAgent: 'smoke', storage: { estimate: async () => ({ usage: 0, quota: 0 }) } },
  console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Date, Math, JSON, Object, Array, String, Number, Boolean,
  parseInt, parseFloat, isNaN, isFinite, Promise, Map, Set, RegExp, Error,
  Event: function () {},
  Symbol, Proxy, Reflect,
  TextEncoder: function () { this.encode = s => { const b = []; for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0xff); return b; }; },
  TextDecoder: function () {},
  Uint8Array, Float32Array, ArrayBuffer,
  requestAnimationFrame: cb => setTimeout(cb, 0),
  performance: { now: () => Date.now(), mark() {}, measure() {} },
  location: { href: '' },
  queueMicrotask: fn => Promise.resolve().then(fn),
  localStorage: windowStub.localStorage,
  sessionStorage: windowStub.sessionStorage,
  crypto: { getRandomValues: arr => { for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256); return arr; } },
  AudioContext: function () {
    return {
      state: 'running', currentTime: 0, destination: {},
      resume: () => Promise.resolve(),
      createOscillator: () => ({ type: '', frequency: { value: 0 }, connect() {}, start() {}, stop() {} }),
      createGain: () => ({ gain: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }),
    };
  },
  indexedDB: {
    open() {
      const req = {};
      req.onsuccess = null; req.onerror = null; req.onupgradeneeded = null;
      setTimeout(() => { if (typeof req.onsuccess === 'function') req.onsuccess(); }, 0);
      return req;
    },
  },
  settings,
  getCachedProducts: async () => [],
  dbGetAll: async () => [],
  dbGet: async () => null,
  dbPut: async () => {},
  dbDelete: async () => {},
  dbMultiOp: async () => [],
  dbClear: async () => {},
  refreshProductsCache: async () => {},
  showToast: () => {},
  playScan: () => {},
  playSuccess: () => {},
  playError: () => {},
  playWarning: () => {},
  t: (k) => k,
  getCurrency: () => 'DA',
  formatPrice: (n) => String(n),
  escapeHtml: (s) => String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),
  addToCart: () => {},
  showMeterQuantityPrompt: () => {},
  lockFocus: () => {},
  renderQuickBoxes: () => {},
  applySettings: () => {},
  applyLanguageDirection: () => {},
  applyThemeFromSettings: () => {},
  applyStructureFromSettings: () => {},
  applyBrand: () => {},
  createAutoBackup: () => {},
  currentView: 'checkout',
  hasPermission: (p) => p === 'settings.edit',
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
sandbox.top = sandbox;
sandbox.window = windowStub;
sandbox.document = documentStub;
sandbox.localStorage = windowStub.localStorage;
sandbox.sessionStorage = windowStub.sessionStorage;
vm.createContext(sandbox);

// ---- load all packaged scripts in index.html order (one shared scope) ----
for (const s of scripts) {
  const code = asar.extractFile(asarPath, s).toString('utf8');
  try {
    vm.runInContext(code, sandbox, { filename: s });
  } catch (e) {
    console.error('FAIL load:', s, '—', e.message);
    process.exit(1);
  }
}
console.log('Obfuscated scripts: all', scripts.length, 'loaded in shared sandbox');

// ---- runtime checks ----
function mustExist(name) {
  const fn = sandbox[name] || sandbox.window[name];
  if (typeof fn !== 'function') {
    console.error('FAIL: missing function after obfuscated load:', name);
    process.exit(1);
  }
  return fn;
}

const applyStructure = mustExist('applyStructure');
const switchView = mustExist('switchView');
const renderVisualCheckout = mustExist('renderVisualCheckout');

// Visual OFF (default): checkout must switch cleanly.
applyStructure('default');
switchView('checkout');
console.log('applyStructure + switchView(checkout) OK — visual OFF');

// Visual ON: flip the setting, re-render, switch again.
const settingsObj = sandbox.settings;
if (!settingsObj || typeof settingsObj !== 'object') {
  console.error('FAIL: settings object not found after obfuscated load');
  process.exit(1);
}
settingsObj.visualCheckoutEnabled = true;
Promise.resolve(renderVisualCheckout()).then(() => {
  switchView('settings');
  switchView('checkout');
  console.log('applyStructure + switchView(checkout) OK — visual ON');
  console.log('OBFUSCATED APP RUNTIME CHECK PASSED');
}).catch(e => {
  console.error('FAIL runtime (visual ON):', e.message);
  process.exit(1);
});

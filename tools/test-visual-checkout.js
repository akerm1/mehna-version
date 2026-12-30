const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

function el() {
  return {
    style: { display: '', setProperty() {} },
    innerHTML: '',
    dataset: {},
    listeners: {},
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
    removeEventListener() {},
    contains() { return true; }
  };
}

const ids = {
  'visual-checkout-wrap': el(),
  'visual-product-grid': el(),
  'visual-category-tabs': el(),
  'quick-boxes-wrap': el(),
  'edit-image': el(),
  'edit-image-preview': el()
};
const calls = { addToCart: [], meter: [], quickBoxes: 0, backup: 0 };
const products = [
  { barcode: '1', name: 'Coton', price: 450, stock: 5, category: 'Tissus', imageData: 'data:image/jpeg;base64,AAA' },
  { barcode: '2', name: 'Lin "°<script>', price: 900, stock: 3, category: 'Tissus', imagePath: 'x" onerror="alert(1)' },
  { barcode: '3', name: 'Série 3', price: 120, stock: 10, category: 'Mercerie', unit: 'mètre' }
];
const timers = [];
const ctx = {
  console, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout() {},
  document: { getElementById: id => ids[id] || null, createElement: () => el() },
  escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  t: k => k, getCurrency: () => 'DA', formatPrice: n => String(n),
  getCachedProducts: async () => products,
  dbPut: async () => {}, refreshProductsCache: async () => {},
  addToCart: (...args) => calls.addToCart.push(args),
  showMeterQuantityPrompt: p => calls.meter.push(p),
  showToast() {}, lockFocus() {},
  renderQuickBoxes: () => { calls.quickBoxes++; },
  settings: { visualCheckoutEnabled: false, visualCheckoutProducts: 'category', visualCheckoutTileSize: 'medium' }
};
ctx.window = { createAutoBackup: () => { calls.backup++; } };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/cart/visual-checkout.js', 'utf8'), ctx);

function closestStub(sel, action, barcode) {
  return function (s) {
    if (sel && s !== sel) return null;
    return { dataset: { action, barcode } };
  };
}

(async () => {
  // Mode OFF: hidden, quick boxes untouched
  await ctx.window.renderVisualCheckout();
  assert.strictEqual(ids['visual-checkout-wrap'].style.display, 'none');
  assert.ok(calls.quickBoxes > 0, 'OFF restores quick boxes');

  // Mode ON: grid + tabs, escape quotes/html, lazy images
  ctx.settings.visualCheckoutEnabled = true;
  await ctx.window.renderVisualCheckout();
  assert.strictEqual(ids['visual-checkout-wrap'].style.display, '');
  assert.strictEqual(ids['quick-boxes-wrap'].style.display, 'none');
  const html = ids['visual-product-grid'].innerHTML;
  assert.strictEqual((html.match(/class="visual-tile"/g) || []).length, 3);
  assert.ok(html.includes('loading="lazy"'));
  assert.ok(!html.includes('<script>') && !html.includes('onerror="alert(1)'), 'HTML escaped');

  // Click tile -> addToCart(p, 1); metre -> addToCart(p)
  const grid = ids['visual-product-grid'];
  const click = grid.listeners.click[0];
  click({ target: { closest: closestStub('.visual-tile', undefined, '1') }, stopPropagation() {} });
  click({ target: { closest: closestStub('.visual-tile', undefined, '3') }, stopPropagation() {} });
  assert.deepStrictEqual(calls.addToCart, [[products[0], 1], [products[2]]]);

  // Explicit + button -> decimal quantity prompt
  click({ target: { closest: closestStub('[data-action]', 'qty', '3') }, stopPropagation() {} });
  assert.strictEqual(calls.meter.length, 1);
  assert.strictEqual(calls.meter[0].barcode, '3');

  // Long-press -> same quantity prompt
  const before = calls.meter.length;
  grid.listeners.pointerdown[0]({ button: 0, clientX: 10, clientY: 10, target: { closest: closestStub('.visual-tile', undefined, '2') } });
  const longPress = timers.find(x => x.ms === 500);
  assert.ok(longPress, 'long-press timer armed');
  longPress.fn();
  assert.strictEqual(calls.meter.length, before + 1);
  assert.strictEqual(calls.meter[before].barcode, '2');

  console.log('VISUAL CHECKOUT CHECK PASSED');
})().catch(e => { console.error(e); process.exit(1); });

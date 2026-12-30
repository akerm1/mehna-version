// Step 4 measurement: visual grid render cost over 500 products (400 with
// imageData data URLs, 4-55 KB), timed with performance.now().
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

// Minimal DOM: getElementById returns a persistent element per id.
const els = {};
function makeEl(id) {
  const listeners = {};
  return {
    id,
    style: { display: '', setProperty() {} },
    innerHTML: '',
    dataset: {},
    _listeners: listeners,
    addEventListener(t, fn) { (listeners[t] ||= []).push(fn); },
    removeEventListener() {},
    contains() { return true; },
  };
}
const ids = {
  'visual-checkout-wrap': makeEl('visual-checkout-wrap'),
  'visual-product-grid': makeEl('visual-product-grid'),
  'visual-category-tabs': makeEl('visual-category-tabs'),
  'quick-boxes-wrap': makeEl('quick-boxes-wrap'),
};
const counts = { dbPut: 0, refresh: 0, addToCart: 0 };
const products = JSON.parse(fs.readFileSync('test_backup_2years_IMAGES.json', 'utf8')).products;
assert.strictEqual(products.length, 500);
assert.strictEqual(products.filter(p => p.imageData).length, 400);
assert.strictEqual(products.filter(p => p.favorite).length, 100);

const ctx = {
  console,
  performance: { now: () => Date.now() },
  setTimeout, clearTimeout,
  document: { getElementById: id => ids[id] || null },
  escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
  t: k => k,
  getCurrency: () => 'DA',
  formatPrice: n => String(n),
  getCachedProducts: async () => products,
  dbPut: async () => { counts.dbPut++; },
  refreshProductsCache: async () => { counts.refresh++; },
  addToCart: () => { counts.addToCart++; },
  showToast() {}, lockFocus() {},
  renderQuickBoxes() {},
  settings: { visualCheckoutEnabled: true, visualCheckoutProducts: 'both', visualCheckoutTileSize: 'medium' },
};
ctx.window = { createAutoBackup() {} };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('js/cart/visual-checkout.js', 'utf8'), ctx);

(async () => {
  let t0 = performance.now();
  await ctx.window.renderVisualCheckout();      // cold: tabs + grid built
  let cold = performance.now() - t0;

  t0 = performance.now();
  await ctx.window.renderVisualCheckout();      // warm: re-render all tab
  let warm = performance.now() - t0;

  // switch to favourites tab (80 products) via delegated click
  ids['visual-category-tabs']._listeners.click[0]({
    target: { closest: s => (s === '.visual-cat-tab' ? { dataset: { cat: '__fav__' } } : null) },
  });
  await new Promise(r => setImmediate(r));
  const favHtml = ids['visual-product-grid'].innerHTML;
  const favTiles = (favHtml.match(/class="visual-tile"/g) || []).length;
  assert.strictEqual(favTiles, 100, 'favourites tab renders 100 tiles');

  t0 = performance.now();
  await ctx.window.renderVisualCheckout();      // warm: favourites tab
  const warmFav = performance.now() - t0;

  // switch back to all products via the (internal) all view
  ids['visual-category-tabs']._listeners.click[0]({
    target: { closest: s => (s === '.visual-cat-tab' ? { dataset: { cat: '__all__' } } : null) },
  });
  await new Promise(r => setImmediate(r));
  const allTiles = (ids['visual-product-grid'].innerHTML.match(/class="visual-tile"/g) || []).length;
  assert.strictEqual(allTiles, 500, 'all view renders 500 tiles');
  const htmlLen = ids['visual-product-grid'].innerHTML.length;

  console.log('Products in dataset       :', products.length, '(400 with imageData, 100 favorites)');
  console.log('Cold render (all tab)     :', cold.toFixed(1) + ' ms');
  console.log('Warm render (all tab)     :', warm.toFixed(1) + ' ms');
  console.log('Favourites tab tiles      :', favTiles);
  console.log('Warm render (favourites)  :', warmFav.toFixed(1) + ' ms');
  console.log('All-tab tiles             :', allTiles);
  console.log('All-tab grid HTML size    :', (htmlLen / 1024 / 1024).toFixed(2) + ' MB (' + htmlLen.toLocaleString() + ' chars)');

  // Toggle ON/OFF with a populated cart: the grid module must never touch cart data.
  const cart = [{ barcode: '1', qty: 3 }, { barcode: '9', qty: 1.5 }];
  ctx.cart = cart;
  ctx.settings.visualCheckoutEnabled = false;
  await ctx.window.renderVisualCheckout();
  assert.strictEqual(ids['visual-checkout-wrap'].style.display, 'none');
  ctx.settings.visualCheckoutEnabled = true;
  await ctx.window.renderVisualCheckout();
  assert.strictEqual(ids['visual-checkout-wrap'].style.display, '');
  assert.deepStrictEqual(ctx.cart, [{ barcode: '1', qty: 3 }, { barcode: '9', qty: 1.5 }], 'cart untouched by toggle');
  console.log('Toggle ON/OFF with cart   : cart unchanged (0 items lost)');
  assert.ok(warm < 1000, 'warm render under 1s');
  assert.ok(cold < 1000, 'cold render under 1s');
  console.log('RENDER PERF CHECK PASSED (<1s both cold and warm, cart intact)');
})().catch(e => { console.error(e); process.exit(1); });

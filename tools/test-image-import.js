/* Minimal runnable check for shared product image resize/compression helper */
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const src = fs.readFileSync('js/cart/visual-checkout.js', 'utf8');
const toasts = [];
let lastCanvas = null;
let fakeImage = null;

class FakeFileReader {
  readAsDataURL(file) {
    this.result = 'data:' + file.type + ';base64,FAKE';
    this.onload();
  }
}
class FakeImage {
  set src(_v) {
    this.naturalWidth = fakeImage.naturalWidth;
    this.naturalHeight = fakeImage.naturalHeight;
    this.onload();
  }
}
function makeCanvas() {
  return {
    width: 0,
    height: 0,
    getContext() {
      return { fillStyle: '', fillRect() {}, drawImage() {} };
    },
    toDataURL(_type, q) {
      return 'data:image/jpeg;base64,' + 'A'.repeat(Math.ceil(200000 * q));
    }
  };
}
const sandbox = {
  window: {},
  document: {
    createElement(tag) {
      assert.strictEqual(tag, 'canvas');
      lastCanvas = makeCanvas();
      return lastCanvas;
    }
  },
  FileReader: FakeFileReader,
  Image: FakeImage,
  escapeHtml(v) {
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  },
  t(key) { return key; },
  showToast(msg, type) { toasts.push([msg, type]); },
  console
};
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'js/cart/visual-checkout.js' });

function makeListeners() {
  const map = {};
  return {
    addEventListener(ev, fn) { map[ev] = fn; },
    fire(ev, obj) { return map[ev] && map[ev](obj); }
  };
}

(async () => {
  const api = sandbox.window;
  assert.strictEqual(typeof api.importProductImage, 'function');
  assert.strictEqual(typeof api.bindProductImagePicker, 'function');
  assert.strictEqual(typeof api.getProductImageData, 'function');

  // Type guard
  assert.strictEqual(await api.importProductImage({ type: 'image/svg+xml', size: 10 }), null);
  assert.strictEqual(toasts[toasts.length - 1][0], 'unsupportedFormat');

  // Size guard
  assert.strictEqual(await api.importProductImage({ type: 'image/jpeg', size: 11 * 1024 * 1024 }), null);
  assert.strictEqual(toasts[toasts.length - 1][0], 'imageTooLarge');

  // Resize max edge 300, preserve aspect ratio, compress to <= 60KB
  fakeImage = { naturalWidth: 1200, naturalHeight: 600 };
  const wide = await api.importProductImage({ type: 'image/png', size: 1024 });
  assert.strictEqual(lastCanvas.width, 300);
  assert.strictEqual(lastCanvas.height, 150);
  assert.ok(wide.startsWith('data:image/jpeg;base64,'));
  assert.ok(wide.length * 0.75 <= 60 * 1024, 'output exceeds 60KB: ' + wide.length);

  fakeImage = { naturalWidth: 400, naturalHeight: 800 };
  await api.importProductImage({ type: 'image/webp', size: 1024 });
  assert.strictEqual(lastCanvas.width, 150);
  assert.strictEqual(lastCanvas.height, 300);

  // Small images are not upscaled
  fakeImage = { naturalWidth: 80, naturalHeight: 40 };
  await api.importProductImage({ type: 'image/jpeg', size: 1024 });
  assert.strictEqual(lastCanvas.width, 80);
  assert.strictEqual(lastCanvas.height, 40);

  // Picker + remove picture action
  const input = Object.assign({ value: '', files: [], dataset: {} }, makeListeners());
  const preview = Object.assign({ innerHTML: '', contains: () => true }, makeListeners());
  api.bindProductImagePicker(input, preview, 'alt');
  input.dataset.imageData = 'data:image/jpeg;base64,OLD';
  api.renderProductImagePreview(preview, input.dataset.imageData, 'x" onload="bad');
  assert.ok(preview.innerHTML.includes('image-remove-btn'));
  assert.ok(!preview.innerHTML.includes('onload="bad'), 'alt must be escaped');
  preview.fire('click', {
    preventDefault() {},
    target: { closest(sel) { return sel === '.image-remove-btn' ? {} : null; } }
  });
  assert.strictEqual(input.dataset.imageData, '');
  assert.strictEqual(input.value, '');
  assert.strictEqual(preview.innerHTML, '');
  assert.strictEqual(await api.getProductImageData(input), '');

  console.log('IMAGE IMPORT CHECK PASSED (resize 300px, aspect, <=60KB, type/size guard, remove picture)');
})().catch(e => { console.error(e); process.exit(1); });

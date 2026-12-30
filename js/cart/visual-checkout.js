/* Product picture import + visual checkout (loaded after quick-boxes.js) */
(function () {
  const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
  const MAX_INPUT_BYTES = 10 * 1024 * 1024;
  const MAX_EDGE = 300;
  const MAX_OUTPUT_BYTES = 60 * 1024;

  function escapeAttr(v) {
    return escapeHtml(String(v == null ? '' : v)).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function readAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Image read failed')); };
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('Image decode failed')); };
      img.src = src;
    });
  }

  async function importProductImage(file) {
    if (!file) return '';
    if (typeof showToast === 'function' && !ALLOWED_TYPES.includes(file.type)) {
      showToast(t('unsupportedFormat'), 'warning');
      return null;
    }
    if (!ALLOWED_TYPES.includes(file.type)) return null;
    if (file.size > MAX_INPUT_BYTES) {
      if (typeof showToast === 'function') showToast(t('imageTooLarge'), 'warning');
      return null;
    }
    try {
      const src = await readAsDataUrl(file);
      const img = await loadImage(src);
      const w0 = img.naturalWidth || img.width;
      const h0 = img.naturalHeight || img.height;
      if (!w0 || !h0) throw new Error('Invalid image dimensions');
      const scale = Math.min(1, MAX_EDGE / Math.max(w0, h0));
      const w = Math.max(1, Math.round(w0 * scale));
      const h = Math.max(1, Math.round(h0 * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      let quality = 0.82;
      let out = canvas.toDataURL('image/jpeg', quality);
      while (out.length * 0.75 > MAX_OUTPUT_BYTES && quality > 0.35) {
        quality = Math.round((quality - 0.12) * 100) / 100;
        out = canvas.toDataURL('image/jpeg', quality);
      }
      return out;
    } catch (err) {
      console.error('importProductImage error:', err);
      if (typeof showToast === 'function') showToast(t('imageReadError'), 'error');
      return null;
    }
  }

  function renderProductImagePreview(previewEl, dataUrl, alt) {
    if (!previewEl) return;
    const src = dataUrl || '';
    previewEl.innerHTML = src
      ? '<img src="' + escapeAttr(src) + '" alt="' + escapeAttr(alt || '') + '">' +
        '<button type="button" class="image-remove-btn" data-i18n="removeImage">' + escapeHtml(t('removeImage')) + '</button>'
      : '';
  }

  function bindProductImagePicker(inputEl, previewEl, alt) {
    if (!inputEl) return;
    const altText = alt || t('previewAlt');
    if (previewEl) {
      previewEl.addEventListener('click', function (ev) {
        const btn = ev.target && ev.target.closest && ev.target.closest('.image-remove-btn');
        if (!btn || !previewEl.contains(btn)) return;
        ev.preventDefault();
        inputEl.value = '';
        if (inputEl.dataset) inputEl.dataset.imageData = '';
        renderProductImagePreview(previewEl, '', altText);
      });
    }
    inputEl.addEventListener('change', async function () {
      const file = this.files && this.files[0];
      if (!file) {
        if (this.dataset) this.dataset.imageData = '';
        renderProductImagePreview(previewEl, '', altText);
        return;
      }
      const dataUrl = await importProductImage(file);
      if (dataUrl === null) {
        this.value = '';
        return;
      }
      if (this.dataset) this.dataset.imageData = dataUrl;
      renderProductImagePreview(previewEl, dataUrl, altText);
    });
  }

  async function getProductImageData(inputEl) {
    if (!inputEl) return '';
    if (inputEl.dataset && inputEl.dataset.imageData !== undefined) {
      return inputEl.dataset.imageData || '';
    }
    const file = inputEl.files && inputEl.files[0];
    if (!file) return '';
    const dataUrl = await importProductImage(file);
    return dataUrl || '';
  }

  /* ---------- Visual checkout grid (admin toggle, default OFF) ---------- */
  const TILE_MIN = { small: '88px', medium: '118px', large: '155px' };
  const INITIAL_COLORS = ['#6C63FF', '#FF6B6B', '#2ECC71', '#FFA502', '#3498DB', '#9B59B6'];
  let visualProducts = [];
  let visualCategory = '__all__';
  let visualRenderSeq = 0;
  let visualBound = false;
  let visualPressTimer = null;
  let visualSuppressClick = false;

  function visualEnabled() {
    return !!(typeof settings !== 'undefined' && settings && settings.visualCheckoutEnabled);
  }

  function initialColor(p) {
    return INITIAL_COLORS[Math.abs(String(p.barcode || '').length + String(p.name || '').length) % INITIAL_COLORS.length];
  }

  function visualTileMarkup(p) {
    const src = p.imageData || p.imagePath || '';
    const name = escapeHtml(String(p.name || p.barcode || ''));
    const currency = typeof getCurrency === 'function' ? getCurrency() : 'DA';
    const price = escapeHtml((typeof formatPrice === 'function' ? formatPrice(p.price) : String(p.price == null ? 0 : p.price)) + ' ' + currency);
    const img = src
      ? '<img src="' + escapeAttr(src) + '" alt="' + name + '" loading="lazy">'
      : '<span class="visual-tile-ph" style="background:' + initialColor(p) + '">' + escapeAttr(String(p.name || p.barcode || '?').trim().charAt(0).toUpperCase()) + '</span>';
    const out = (typeof p.stock === 'number' && p.stock <= 0) ? ' is-out' : '';
    const fav = !!p.favorite;
    const barcode = escapeAttr(p.barcode || '');
    return '<div class="visual-tile-wrap' + out + '" data-barcode="' + barcode + '">' +
      '<button type="button" class="visual-tile" data-barcode="' + barcode + '" title="' + escapeAttr(t('clickToAdd')) + '">' +
        img +
        '<span class="visual-tile-name">' + name + '</span>' +
        '<span class="visual-tile-price">' + price + '</span>' +
      '</button>' +
      
      '<button type="button" class="visual-tile-fav' + (fav ? ' active' : '') + '" data-action="fav" data-barcode="' + barcode + '" title="' + escapeAttr(t('visualFavoriteToggle')) + '" aria-label="' + escapeAttr(t('visualFavoriteToggle')) + '" aria-pressed="' + fav + '">' + (fav ? '★' : '☆') + '</button>' +
      '</div>';
  }

  async function loadVisualProducts() {
    if (typeof getCachedProducts === 'function') {
      const cached = await getCachedProducts();
      if (Array.isArray(cached)) return cached;
    }
    if (typeof dbGetAll === 'function') return (await dbGetAll('products')) || [];
    return [];
  }

  function findVisualProduct(barcode) {
    return visualProducts.find(function (p) { return String(p.barcode) === String(barcode); });
  }

  async function visualAddProduct(p) {
    if (!p) return;
    try {
      if (typeof addToCart === 'function') {
        if (p.unit === 'mètre') addToCart(p);
        else addToCart(p, 1);
      }
      if (window.currentView === 'checkout' && typeof lockFocus === 'function') lockFocus();
    } catch (err) {
      console.error('visualAddProduct error:', err);
    }
  }

  function visualOpenQtyPrompt(p) {
    if (!p) return;
    if (typeof showMeterQuantityPrompt === 'function') showMeterQuantityPrompt(p);
    else if (typeof addToCart === 'function') addToCart(p);
  }

  async function visualToggleFavorite(barcode) {
    const p = findVisualProduct(barcode);
    if (!p) return;
    p.favorite = !p.favorite;
    try {
      if (typeof dbPut === 'function') await dbPut('products', p);
      if (typeof refreshProductsCache === 'function') await refreshProductsCache();
      if (typeof showToast === 'function') showToast(t('settingsSaved'), 'success');
      if (typeof window.createAutoBackup === 'function') window.createAutoBackup();
      await renderVisualCheckout();
    } catch (err) {
      p.favorite = !p.favorite;
      console.error('visualToggleFavorite error:', err);
      if (typeof showToast === 'function') showToast(t('settingsError'), 'error');
    }
  }

  function clearVisualPress() {
    if (visualPressTimer) { clearTimeout(visualPressTimer); visualPressTimer = null; }
  }

  function bindVisualEvents() {
    const wrap = document.getElementById('visual-checkout-wrap');
    if (!wrap || visualBound) return;
    visualBound = true;
    const tabs = document.getElementById('visual-category-tabs');
    const grid = document.getElementById('visual-product-grid');
    const catImgs = document.getElementById('visual-category-images');
    const scrollLeftBtn = document.getElementById('visual-cat-scroll-left');
    const scrollRightBtn = document.getElementById('visual-cat-scroll-right');
    if (scrollLeftBtn) scrollLeftBtn.addEventListener('click', function () { if (tabs) tabs.scrollBy({ left: -240, behavior: 'smooth' }); });
    if (scrollRightBtn) scrollRightBtn.addEventListener('click', function () { if (tabs) tabs.scrollBy({ left: 240, behavior: 'smooth' }); });

    tabs && tabs.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest && ev.target.closest('.visual-cat-tab');
      if (!btn || !tabs.contains(btn)) return;
      visualCategory = btn.dataset.cat || '__all__';
      renderVisualCheckout();
    });
    catImgs && catImgs.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest && ev.target.closest('.visual-cat-img');
      if (!btn || !catImgs.contains(btn)) return;
      visualCategory = btn.dataset.cat || '__all__';
      renderVisualCheckout();
    });

    grid && grid.addEventListener('click', function (ev) {
      if (visualSuppressClick) { visualSuppressClick = false; return; }
      const target = ev.target && ev.target.closest && ev.target.closest('[data-action]');
      if (target && target.dataset.action === 'qty') {
        ev.stopPropagation();
        visualOpenQtyPrompt(findVisualProduct(target.dataset.barcode));
        return;
      }
      if (target && target.dataset.action === 'fav') {
        ev.stopPropagation();
        visualToggleFavorite(target.dataset.barcode);
        return;
      }
      const tile = ev.target && ev.target.closest && ev.target.closest('.visual-tile');
      if (tile && grid.contains(tile)) visualAddProduct(findVisualProduct(tile.dataset.barcode));
    });

    grid && grid.addEventListener('pointerdown', function (ev) {
      if (ev.button != null && ev.button !== 0) return;
      const tile = ev.target && ev.target.closest && ev.target.closest('.visual-tile');
      if (!tile || !grid.contains(tile)) return;
      clearVisualPress();
      const startX = ev.clientX, startY = ev.clientY;
      const p = findVisualProduct(tile.dataset.barcode);
      visualPressTimer = setTimeout(function () {
        visualPressTimer = null;
        visualSuppressClick = true;
        visualOpenQtyPrompt(p);
        setTimeout(function () { visualSuppressClick = false; }, 400);
      }, 500);
      const cancel = function () {
        clearVisualPress();
        grid.removeEventListener('pointermove', onMove);
        grid.removeEventListener('pointerup', cancel);
        grid.removeEventListener('pointercancel', cancel);
      };
      const onMove = function (e) {
        if (Math.abs(e.clientX - startX) > 12 || Math.abs(e.clientY - startY) > 12) cancel();
      };
      grid.addEventListener('pointermove', onMove);
      grid.addEventListener('pointerup', cancel);
      grid.addEventListener('pointercancel', cancel);
    });
    grid && grid.addEventListener('scroll', clearVisualPress, { passive: true });
    grid && grid.addEventListener('pointercancel', clearVisualPress);
  }

  async function renderVisualCheckout() {
    const wrap = document.getElementById('visual-checkout-wrap');
    const grid = document.getElementById('visual-product-grid');
    const tabs = document.getElementById('visual-category-tabs');
    const catImgs = document.getElementById('visual-category-images');
    const quickWrap = document.getElementById('quick-boxes-wrap');
    const productsPanel = document.getElementById('checkout-products-panel');
    const mainLayout = document.getElementById('checkout-main-layout');
    if (!wrap || !grid || !tabs) return;
    bindVisualEvents();
    if (!visualEnabled()) {
      wrap.style.display = 'none';
      if (quickWrap) quickWrap.style.display = '';
      visualProducts = [];
      if (mainLayout) mainLayout.classList.remove('visual-layout-active');
      if (typeof renderQuickBoxes === 'function') renderQuickBoxes();
      return;
    }
    wrap.style.display = '';
    if (quickWrap) quickWrap.style.display = 'none';
    if (productsPanel) productsPanel.style.display = 'flex';
    if (mainLayout) mainLayout.classList.add('visual-layout-active');
    wrap.style.setProperty('--visual-tile-min', TILE_MIN[settings.visualCheckoutTileSize] || TILE_MIN.medium);
    const seq = ++visualRenderSeq;
    let products = [];
    try { products = await loadVisualProducts(); }
    catch (err) { console.error('renderVisualCheckout load error:', err); }
    if (seq !== visualRenderSeq || !visualEnabled()) return;
    visualProducts = Array.isArray(products) ? products : [];
    const mode = settings.visualCheckoutProducts || 'category';
    const uncat = typeof t === 'function' ? t('uncategorized') : '';
    const cats = [];
    visualProducts.forEach(function (p) {
      const c = String(p.category || uncat || '').trim();
      if (c && cats.indexOf(c) === -1) cats.push(c);
    });
    cats.sort(function (a, b) { return a.localeCompare(b); });
    const tabsList = [{ key: '__fav__', label: t('visualFavorites') }];
    if (mode !== 'favourites') cats.forEach(function (c) { tabsList.push({ key: 'cat:' + c, label: c }); });
    if (visualCategory !== '__all__' && !tabsList.some(function (x) { return x.key === visualCategory; })) {
      visualCategory = tabsList.length ? tabsList[0].key : '__fav__';
    }
    // load category images
    let catRecords = [];
    try { if (typeof dbGetAll === 'function') catRecords = (await dbGetAll('categories')) || []; } catch (e) { catRecords = []; }
    const imgMap = {};
    catRecords.forEach(function (c) { if (c && c.name) imgMap[String(c.name)] = c.imageData || ''; });

    tabs.innerHTML = tabsList.map(function (x) {
      const active = x.key === visualCategory;
      let imgHtml = '';
      if (x.key === '__all__') {
        imgHtml = '<span style="font-size:20px;">🗂</span>';
      } else if (x.key === '__fav__') {
        imgHtml = '<span style="font-size:20px;">★</span>';
      } else if (x.key.indexOf('cat:') === 0) {
        const cname = x.key.slice(4);
        const src = imgMap[cname];
        if (src) {
          imgHtml = '<img src="' + escapeAttr(src) + '" alt="' + escapeAttr(cname) + '" style="width:36px;height:36px;object-fit:cover;border-radius:6px;">';
        } else {
          imgHtml = '<span style="width:36px;height:36px;border-radius:6px;background:#eee;display:inline-flex;align-items:center;justify-content:center;font-weight:700;color:#888;">' + escapeHtml((cname || '?').charAt(0).toUpperCase()) + '</span>';
        }
      }
      return '<button type="button" class="visual-cat-tab' + (active ? ' active' : '') + '" data-cat="' + escapeAttr(x.key) + '" aria-pressed="' + active + '" style="display:inline-flex;flex-direction:column;align-items:center;gap:4px;padding:6px 10px;min-width:70px;">' +
        imgHtml +
        '<span style="font-size:11px;font-weight:600;">' + escapeHtml(x.label) + '</span>' +
        '</button>';
    }).join('');
    // hide separate image row
    if (catImgs) { catImgs.style.display = 'none'; catImgs.innerHTML = ''; }
    const filtered = visualProducts.filter(function (p) {
      if (visualCategory === '__all__') return true;
      if (visualCategory === '__fav__') return !!p.favorite;
      if (visualCategory.indexOf('cat:') === 0) return String(p.category || uncat || '').trim() === visualCategory.slice(4);
      return true;
    });
    grid.innerHTML = filtered.map(visualTileMarkup).join('') || '<div class="visual-empty">' + escapeHtml(t('visualNoProducts')) + '</div>';
  }

  window.importProductImage = importProductImage;
  window.renderProductImagePreview = renderProductImagePreview;
  window.bindProductImagePicker = bindProductImagePicker;
  window.getProductImageData = getProductImageData;
  window.renderVisualCheckout = renderVisualCheckout;
  window.initVisualCheckout = bindVisualEvents;
  console.log('🖼️ Visual checkout module loaded');
})();

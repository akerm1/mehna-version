/* Category images for visual checkout (loaded after inventory-categories.js) */
(function () {
  async function getCategories() {
    try { return (await dbGetAll('categories')) || []; } catch (e) { return []; }
  }

  async function saveCategoryImage(name, dataUrl) {
    const existing = await dbGet('categories', name);
    const rec = existing ? Object.assign({}, existing) : { name: name, createdAt: new Date().toISOString() };
    rec.imageData = dataUrl || '';
    await dbPut('categories', rec);
  }

  async function renderCategoryImages() {
    const container = document.getElementById('category-images-list');
    if (!container) return;
    const cats = (await getCategories()).slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    if (!cats.length) {
      container.innerHTML = '<span style="color:#999;font-size:13px;">' + escapeHtml(t('noCategoryCreated')) + '</span>';
      return;
    }
    container.innerHTML = cats.map(function (c) {
      const name = String(c.name || '');
      const src = c.imageData || '';
      const thumb = src
        ? '<img src="' + escapeAttr(src) + '" alt="' + escapeAttr(name) + '" style="width:40px;height:40px;object-fit:cover;border-radius:6px;">'
        : '<div style="width:40px;height:40px;border-radius:6px;background:#eee;display:flex;align-items:center;justify-content:center;font-weight:700;color:#888;">' + escapeHtml(name.charAt(0).toUpperCase() || '?') + '</div>';
      return '<div class="cat-img-chip" style="display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border:1px solid #e0e0e0;border-radius:8px;background:#fff;">' +
        thumb +
        '<span style="font-size:12px;font-weight:600;">' + escapeHtml(name) + '</span>' +
        '<input type="file" accept="image/*" class="cat-img-input" data-cat="' + escapeAttr(name) + '" style="display:none;">' +
        '<button type="button" class="btn btn-sm" data-action="set-cat-img" data-cat="' + escapeAttr(name) + '" title="Ajouter image">📷</button>' +
        (src ? '<button type="button" class="btn btn-sm" data-action="remove-cat-img" data-cat="' + escapeAttr(name) + '" title="Supprimer image">🗑</button>' : '') +
        '</div>';
    }).join('');
  }

  function escapeAttr(v) {
    return escapeHtml(String(v == null ? '' : v)).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // delegate clicks
  document.addEventListener('click', async function (ev) {
    const btn = ev.target && ev.target.closest && ev.target.closest('[data-action="set-cat-img"],[data-action="remove-cat-img"]');
    if (!btn) return;
    const action = btn.getAttribute('data-action');
    const name = btn.getAttribute('data-cat');
    if (action === 'set-cat-img') {
      const input = document.querySelector('.cat-img-input[data-cat="' + CSS.escape(name) + '"]');
      if (input) input.click();
    } else if (action === 'remove-cat-img') {
      try {
        await saveCategoryImage(name, '');
        if (typeof showToast === 'function') showToast(t('categoryImageRemoved'), 'success');
        await renderCategoryImages();
        if (typeof window.createAutoBackup === 'function') window.createAutoBackup();
      } catch (e) { console.error(e); }
    }
  });

  document.addEventListener('change', async function (ev) {
    const input = ev.target && ev.target.classList && ev.target.classList.contains('cat-img-input') ? ev.target : null;
    if (!input) return;
    const file = input.files && input.files[0];
    const name = input.getAttribute('data-cat');
    if (!file) return;
    try {
      const dataUrl = (typeof importProductImage === 'function') ? await importProductImage(file) : null;
      if (dataUrl === null) { input.value = ''; return; }
      await saveCategoryImage(name, dataUrl || '');
      if (typeof showToast === 'function') showToast(t('categoryImageSet'), 'success');
      await renderCategoryImages();
      if (typeof window.createAutoBackup === 'function') window.createAutoBackup();
    } catch (e) {
      console.error('category image error:', e);
      if (typeof showToast === 'function') showToast(t('settingsError'), 'error');
    } finally {
      input.value = '';
    }
  });

  // wrap loadCategoriesList to refresh images
  function wrapLoad() {
    if (typeof window.loadCategoriesList === 'function' && !window.loadCategoriesList._wrapped) {
      const orig = window.loadCategoriesList;
      const wrapped = async function () {
        const r = await orig.apply(this, arguments);
        try { await renderCategoryImages(); } catch (e) { console.error(e); }
        return r;
      };
      wrapped._wrapped = true;
      window.loadCategoriesList = wrapped;
    }
  }

  function init() {
    wrapLoad();
    renderCategoryImages();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // also re-render when inventory view shown
  window.renderCategoryImages = renderCategoryImages;
  console.log('🖼️ Category images module loaded');
})();

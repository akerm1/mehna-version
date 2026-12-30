// ============================================================
// I18N ENGINE — language lookup, plurals, fallback, direction
// Default language: French ('fr'). Supported: 'fr', 'ar'.
// ============================================================

const I18N_SUPPORTED = ['fr', 'ar'];
const I18N_RTL = { ar: true };
const _i18nWarned = new Set();

function _i18nHas(obj, key) {
  return !!obj && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined && obj[key] !== null;
}

function getCurrentLanguage() {
  try {
    if (typeof settings !== 'undefined' && settings && I18N_SUPPORTED.indexOf(settings.language) !== -1) {
      return settings.language;
    }
  } catch (e) {}
  return 'fr';
}

function isRtlLanguage(lang) {
  return lang === 'ar';
}

function _i18nPluralCategory(lang, count) {
  try {
    if (typeof Intl !== 'undefined' && Intl.PluralRules) {
      return new Intl.PluralRules(lang === 'ar' ? 'ar' : 'fr').select(count);
    }
  } catch (e) {}
  return Number(count) === 1 ? 'one' : 'other';
}

function _i18nWarnMissing(lang, key) {
  const id = lang + ':' + key;
  if (_i18nWarned.has(id)) return;
  _i18nWarned.add(id);
  try {
    if (typeof console !== 'undefined' && console.warn) {
      console.warn(
        '[i18n] Missing ' + lang + ' key "' + key + '"' +
        (lang !== 'fr' ? ' — French fallback used.' : '.')
      );
    }
  } catch (e) {}
}

/**
 * Translate a key.
 * - Params: {{name}} placeholders.
 * - Plurals: pass params.count; looks up key_zero/_one/_two/_few/_many/_other
 *   (via Intl.PluralRules), then key_other, then key.
 * - Fallback: current language -> French -> key itself.
 */
function t(key, params = {}) {
  if (key === undefined || key === null) return '';
  const lang = getCurrentLanguage();
  const baseKey = String(key);
  const safeParams = (params && typeof params === 'object') ? params : {};
  if (!Object.prototype.hasOwnProperty.call(safeParams, 'currency')) {
    try { safeParams.currency = getCurrency(); } catch (e) { safeParams.currency = 'DA'; }
  }

  let lookupKeys = [baseKey];
  if (Object.prototype.hasOwnProperty.call(safeParams, 'count')) {
    const rawCount = safeParams.count;
    const n = Number(rawCount);
    if (rawCount !== '' && rawCount !== null && rawCount !== undefined && isFinite(n)) {
      const category = _i18nPluralCategory(lang, n);
      lookupKeys = [baseKey + '_' + category, baseKey + '_other', baseKey];
    }
  }

  let value;
  const currentDict = translations && translations[lang];
  for (let i = 0; i < lookupKeys.length; i++) {
    if (_i18nHas(currentDict, lookupKeys[i])) {
      value = currentDict[lookupKeys[i]];
      break;
    }
  }

  if (value === undefined && lang !== 'fr') {
    _i18nWarnMissing(lang, baseKey);
    const frDict = translations && translations.fr;
    for (let i = 0; i < lookupKeys.length; i++) {
      if (_i18nHas(frDict, lookupKeys[i])) {
        value = frDict[lookupKeys[i]];
        break;
      }
    }
  } else if (value === undefined) {
    _i18nWarnMissing(lang, baseKey);
  }

  if (value === undefined) return baseKey;
  if (typeof value !== 'string') value = String(value);

  try {
    const entries = Object.entries(safeParams);
    for (let i = 0; i < entries.length; i++) {
      const name = String(entries[i][0]).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const replacement = entries[i][1] === undefined || entries[i][1] === null ? '' : String(entries[i][1]);
      value = value.replace(new RegExp('\\{\\{' + name + '\\}\\}', 'g'), replacement);
    }
  } catch (e) {}

  return value;
}

function getCurrency() {
  let currency = 'DA';
  try {
    if (typeof settings !== 'undefined' && settings && settings['currency']) currency = String(settings['currency']);
  } catch (e) {}
  if (getCurrentLanguage() === 'ar' && currency === 'DA') return '\u200Eد.ج\u200E';
  return currency;
}

function getShopName() {
  if (typeof settings !== 'undefined' && settings && settings['shopName']) {
    const name = String(settings['shopName']).trim();
    if (name) return name;
  }
  return t('appName');
}

function getLocale() {
  const lang = getCurrentLanguage();
  const useArabicDigits = (typeof settings !== 'undefined' && settings && settings.digits === 'arabic');
  const numbering = useArabicDigits ? 'arab' : 'latn';
  if (lang === 'ar') return 'ar-DZ-u-nu-' + numbering;
  var base = (typeof settings !== 'undefined' && settings && settings.locale) ? String(settings.locale) : 'fr-FR';
  // Strip any existing -u-nu- suffix to avoid doubling (e.g. fr-FR-u-nu-latn-u-nu-latn)
  base = base.replace(/-u-nu-(latn|arab)$/i, '');
  return base + '-u-nu-' + numbering;
}

function formatNumber(value, options) {
  const n = Number(value);
  if (!isFinite(n)) return value === undefined || value === null ? '' : String(value);
  try {
    if (typeof Intl !== 'undefined' && Intl.NumberFormat) {
      const opts = Object.assign({ maximumFractionDigits: 2 }, options || {});
      return new Intl.NumberFormat(getLocale(), opts).format(n);
    }
  } catch (e) {}
  return String(n);
}

function formatCurrency(value, options) {
  const n = Number(value);
  if (!isFinite(n)) return value === undefined || value === null ? '' : String(value);
  return formatNumber(n, Object.assign({ minimumFractionDigits: 0, maximumFractionDigits: 2 }, options || {})) + ' ' + getCurrency();
}

function applyBrand() {
  try {
    const name = getShopName();
    document.title = name;
    document.querySelectorAll('[data-i18n="appName"]').forEach(el => {
      el.textContent = name;
    });
    const header = document.querySelector('.classic-titlebar-text');
    if (header) header.textContent = name + ' — POS TERMINAL';
  } catch (e) {
    console.warn('applyBrand error:', e);
  }
}

function formatDate(value) {
  try {
    const lang = getCurrentLanguage();
    const loc = lang === 'ar' ? 'ar-DZ-u-nu-latn' : 'fr-FR';
    return new Date(value).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch (e) {
    return value;
  }
}

// Apply <html lang> and <html dir> from the current language.
function applyLanguageDirection() {
  const lang = getCurrentLanguage();
  const rtl = isRtlLanguage(lang);
  try {
    const html = document.documentElement;
    if (html) {
      html.lang = lang;
      html.dir = rtl ? 'rtl' : 'ltr';
      if (typeof html.setAttribute === 'function') {
        html.setAttribute('lang', lang);
        html.setAttribute('dir', rtl ? 'rtl' : 'ltr');
      }
    }
    if (document.body && document.body.classList) {
      document.body.classList.toggle('rtl', rtl);
      document.body.classList.toggle('lang-ar', lang === 'ar');
    }
  } catch (e) {
    console.warn('applyLanguageDirection error:', e);
  }
  return lang;
}

function applyStaticTranslations() {
  try {
    document.querySelectorAll('[data-i18n]').forEach(el => {
      const key = el.getAttribute('data-i18n');
      if (key && typeof t === 'function') el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key && typeof t === 'function') el.placeholder = t(key);
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
      const key = el.getAttribute('data-i18n-title');
      if (key && typeof t === 'function') el.title = t(key);
    });
    document.querySelectorAll('[data-i18n-aria-label]').forEach(el => {
      const key = el.getAttribute('data-i18n-aria-label');
      if (key && typeof t === 'function') {
        if (typeof el.setAttribute === 'function') el.setAttribute('aria-label', t(key));
        else el['aria-label'] = t(key);
      }
    });
    document.querySelectorAll('[data-i18n-alt]').forEach(el => {
      const key = el.getAttribute('data-i18n-alt');
      if (key && typeof t === 'function') el.alt = t(key);
    });
  } catch (e) {
    console.warn('applyStaticTranslations error:', e);
  }
}

// Save language in settings (display setting only; no sale/stock data changes).
function syncDesktopLanguage(lang) {
  try {
    if (typeof window !== 'undefined' && window.vollarApp && typeof window.vollarApp.setUiLanguage === 'function') {
      window.vollarApp.setUiLanguage(lang);
    }
  } catch (e) {}
}

async function setLanguage(lang) {
  const next = I18N_SUPPORTED.indexOf(lang) !== -1 ? lang : 'fr';
  try {
    if (typeof settings !== 'undefined' && settings) settings.language = next;
  } catch (e) {}
  syncDesktopLanguage(next);
  applyLanguageDirection();
  applyStaticTranslations();
  try {
    if (typeof dbPut === 'function') {
      await dbPut('settings', { key: 'language', value: next });
    }
  } catch (e) {
    console.warn('setLanguage: dbPut failed:', e);
  }
  return next;
}

// Called by the Settings language selector. Switches in place (cart is kept).
async function changeLanguage(lang) {
  const next = I18N_SUPPORTED.indexOf(lang) !== -1 ? lang : 'fr';
  if (next === getCurrentLanguage()) return next;
  await setLanguage(next);
  try {
    if (typeof applyLanguage === 'function') applyLanguage();
  } catch (e) {
    console.warn('changeLanguage: applyLanguage failed:', e);
  }
  // Reload so all dynamic labels (payment methods, expense categories, etc.)
  // are created in the newly selected language.
  try { window.location.reload(); } catch (e) {}
  try {
    const select = document.getElementById('settings-language');
    if (select) select.value = next;
  } catch (e) {}
  try {
    if (typeof showToast === 'function') showToast(t('languageChanged'), 'success');
  } catch (e) {}
  return next;
}

function applyLanguage() {
  try {
    try {
      if (typeof EXPENSE_CATEGORIES !== 'undefined') {
        EXPENSE_CATEGORIES = [
          t('expense.e3828148'), t('expense.b1f912ef'), t('expense.76e713d3'), t('expense.64387202'),
          t('expense.9855aa5a'), t('expense.c10d76c9'), t('expense.2c998325'), t('common.94de303b'),
          t('expense.4588d193'), t('expense.7e96ac10'), t('expense.0db809cc'), t('variantTypeOther')
        ];
      }
    } catch (e) {}
    syncDesktopLanguage(getCurrentLanguage());
    applyLanguageDirection();
    updateNavTabs();
    if (typeof applyRolePermissions === 'function') applyRolePermissions();
    applyStaticTranslations();
    applyBrand();
    try {
      const userNameEl = document.getElementById('current-user-name');
      if (userNameEl && typeof currentUser !== 'undefined' && currentUser && (currentUser.name === 'Administrateur' || currentUser.name === 'مسؤول')) {
        userNameEl.textContent = t('adminRole');
      }
      document.querySelectorAll('.lock-user-name').forEach(function (el) {
        if (el.textContent === 'Administrateur' || el.textContent === 'مسؤول') el.textContent = t('adminRole');
      });
      // Translate the default administrator name wherever it appears.
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      let node;
      while (node = walk.nextNode()) {
        if (node.nodeValue && node.nodeValue.trim() === 'Administrateur') node.nodeValue = t('adminRole');
      }
    } catch (e) {}
    try { if (typeof _showMachineCode === 'function') _showMachineCode(); } catch (e) {}

    if (typeof currentView !== 'undefined') {
      switch (currentView) {
        case 'checkout':
          if (typeof renderCart === 'function') renderCart();
          if (typeof renderQuickBoxes === 'function') renderQuickBoxes();
          break;
        case 'inventory':
          if (typeof loadInventory === 'function') loadInventory();
          break;
        case 'customers':
          if (typeof loadCustomers === 'function') loadCustomers();
          break;
        case 'suppliers':
          if (typeof loadSuppliers === 'function') loadSuppliers();
          if (typeof renderLowStockPanel === 'function') renderLowStockPanel();
          break;
        case 'expenses':
          try {
            if (typeof EXPENSE_CATEGORIES !== 'undefined') {
              EXPENSE_CATEGORIES = [
                t('expense.e3828148'), t('expense.b1f912ef'), t('expense.76e713d3'), t('expense.64387202'),
                t('expense.9855aa5a'), t('expense.c10d76c9'), t('expense.2c998325'), t('common.94de303b'),
                t('expense.4588d193'), t('expense.7e96ac10'), t('expense.0db809cc'), t('variantTypeOther')
              ];
            }
          } catch (e) {}
          if (typeof loadExpenses === 'function') loadExpenses();
          if (typeof populateExpenseCategoryOptions === 'function') populateExpenseCategoryOptions();
          if (typeof renderCategoryManager === 'function') renderCategoryManager();
          if (typeof renderExpensesDay === 'function') renderExpensesDay();
          break;
        case 'analytics':
          if (typeof setupAnalyticsView === 'function') setupAnalyticsView();
          break;
        case 'settings':
          if (typeof updateSettingsInfo === 'function') updateSettingsInfo();
          if (typeof renderThemeSelector === 'function') renderThemeSelector();
          if (typeof renderStructureSelector === 'function') renderStructureSelector();
          break;
        case 'users':
          if (typeof hasPermission === 'function' && hasPermission('users.view')) {
            if (typeof loadUsers === 'function') loadUsers();
          } else if (typeof loadSelfProfile === 'function') {
            loadSelfProfile();
          }
          break;
        case 'promotions':
          if (typeof loadPromotions === 'function') {
            loadPromotions().then(function () {
              if (typeof renderPromotionsScreen === 'function') renderPromotionsScreen();
            });
          }
          break;
      }
    }
  } catch (e) {
    console.error('Language switch error:', e);
  }
}

function updateNavTabs() {
  document.querySelectorAll('.nav-tab').forEach(tab => {
    const view = tab.dataset.view;
    const navLabelKeys = {
      checkout: 'navCheckout',
      inventory: 'navInventory',
      customers: 'navCustomers',
      suppliers: 'navSuppliers',
      expenses: 'navExpenses',
      analytics: 'navAnalytics',
      promotions: 'navPromotions',
      settings: 'navSettings',
      users: 'navUsers'
    };
    if (!navLabelKeys[view]) return;
    const parts = t(navLabelKeys[view]).trim().split(/\s+/);
    const icon = parts.shift() || '🧩';
    const label = parts.join(' ');
    let iconEl = tab.querySelector('.nav-icon');
    let labelEl = tab.querySelector('.nav-label');
    if (!iconEl || !labelEl) {
      const badge = tab.querySelector('.low-stock-badge');
      tab.innerHTML = '<span class="nav-icon"></span><span class="nav-label"></span>';
      if (badge) tab.appendChild(badge);
      iconEl = tab.querySelector('.nav-icon');
      labelEl = tab.querySelector('.nav-label');
    }
    if (iconEl) iconEl.textContent = icon;
    if (labelEl) labelEl.textContent = label;
    tab.title = label;
  });
}

window['t'] = t;
window['getCurrency'] = getCurrency;
window['getShopName'] = getShopName;
window['getLocale'] = getLocale;
window['formatNumber'] = formatNumber;
window['formatCurrency'] = formatCurrency;
window['applyBrand'] = applyBrand;
window['formatDate'] = formatDate;
window['applyLanguage'] = applyLanguage;
window['applyLanguageDirection'] = applyLanguageDirection;
window['applyStaticTranslations'] = applyStaticTranslations;
window['setLanguage'] = setLanguage;
window['changeLanguage'] = changeLanguage;
window['getCurrentLanguage'] = getCurrentLanguage;
window['isRtlLanguage'] = isRtlLanguage;

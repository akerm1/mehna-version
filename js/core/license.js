// ============================================================
// LICENCE — permanent, machine-bound, Ed25519-signed. No expiry/renewal.
// The main process owns the machine code and the proof file; this file only
// drives the activation screen and stores a mirrored record in IndexedDB.
// ============================================================

let _licenseMachineCode = '';

function _normalizeLicense(value) {
  if (!value) return null;
  if (value.value && typeof value.value === 'object') return Object.assign({}, value.value);
  return Object.assign({}, value);
}

function _licenseCookieRead() {
  try {
    const cookie = (document.cookie || '').split(';').map(x => x.trim())
      .find(x => x.indexOf('vollar_license=') === 0);
    return cookie ? JSON.parse(decodeURIComponent(cookie.slice('vollar_license='.length))) : null;
  } catch (err) {
    return null;
  }
}

function _licenseCookieWrite(record) {
  try {
    document.cookie = 'vollar_license=' + encodeURIComponent(JSON.stringify(record)) +
      '; Max-Age=315360000; path=/; SameSite=Lax';
  } catch (err) { /* IndexedDB remains the source */ }
}

function _licenseRecord(fields) {
  const today = new Date().toISOString().split('T')[0];
  return {
    key: 'license',
    value: {
      schema: 2,
      activated: !!fields.activated,
      shopName: fields.shopName || '',
      licenseKey: fields.licenseKey || '',
      activatedAt: fields.activatedAt || today
    }
  };
}

async function _licenseState() {
  if (window.vollarApp && typeof window.vollarApp.getLicenseState === 'function') {
    try {
      const state = await window.vollarApp.getLicenseState();
      _licenseMachineCode = (state && state.machineCode) || '';
      return state || { machineCode: '', proof: false };
    } catch (err) {
      console.error('[License] getLicenseState error:', err);
    }
  }
  return { machineCode: '', proof: false };
}

function _showMachineCode() {
  const el = document.getElementById('activation-machine-code');
  if (el) el.textContent = _licenseMachineCode || t("auth.f590aa10");
}

async function validateLicenseKey(shopName, licenseKey) {
  const shop = String(shopName || '').trim();
  const key = String(licenseKey || '').trim();
  if (!shop || !key) return false;
  if (!window.vollarApp || typeof window.vollarApp.activateLicense !== 'function') return false;
  try {
    const result = await window.vollarApp.activateLicense(shop, key);
    return !!(result && result.ok);
  } catch (err) {
    console.error('[License] activateLicense error:', err);
    return false;
  }
}

function showActivationOverlay() {
  const overlay = document.getElementById('activation-overlay');
  if (overlay) overlay.style.display = 'flex';
  const lock = document.getElementById('lock-screen');
  if (lock) {
    lock.classList.remove('active');
    lock.style.display = 'none';
  }
}

function hideActivationOverlay() {
  const overlay = document.getElementById('activation-overlay');
  if (overlay) overlay.style.display = 'none';
  const lock = document.getElementById('lock-screen');
  if (lock) {
    lock.style.display = '';
    lock.classList.add('active');
  }
}

async function requireActivation() {
  // Browser demo (no Electron shell): no machine code / activation possible — skip.
  if (!window.vollarApp) return false;
  try {
    const state = await _licenseState();
    _showMachineCode();
    let record = null;
    try { record = _normalizeLicense(await dbGet('settings', 'license')); } catch (err) { /* DB not ready */ }
    if (!record || record.activated !== true) {
      const cookie = _licenseCookieRead();
      if (cookie && cookie.activated === true) record = _normalizeLicense(cookie);
    }
    if (state.proof) {
      if (record && record.activated === true) _licenseCookieWrite(record);
      return false;
    }
  } catch (err) {
    console.error('[License] requireActivation error:', err);
  }
  showActivationOverlay();
  return true;
}

async function submitActivation() {
  const shopInput = document.getElementById('activation-shop-name');
  const keyInput = document.getElementById('activation-license-key');
  const errorBox = document.getElementById('activation-error');
  if (errorBox) errorBox.textContent = '';
  const shop = shopInput ? String(shopInput.value || '').trim() : '';
  const key = keyInput ? String(keyInput.value || '').trim() : '';
  if (!shop || !key) {
    if (errorBox) errorBox.textContent = t("auth.605ca75f");
    return;
  }
  if (!await validateLicenseKey(shop, key)) {
    if (errorBox) {
      errorBox.textContent = !window.vollarApp
        ? t("auth.71be35d5")
        : (t("auth.555beaa9") + " ") +
          (_licenseMachineCode || '?') + '. Envoyez-le au revendeur.';
    }
    return;
  }
  try {
    const record = _licenseRecord({ activated: true, shopName: shop, licenseKey: key });
    await dbPut('settings', record);
    _licenseCookieWrite(record);
    hideActivationOverlay();
    bootstrapApp();
  } catch (err) {
    console.error('[License] submitActivation error:', err);
    if (errorBox) errorBox.textContent = t("auth.43a5e3a7");
  }
}

window.requireActivation = requireActivation;
window.submitActivation = submitActivation;
window.validateLicenseKey = validateLicenseKey;

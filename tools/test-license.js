// Small runnable check for the machine-bound licence gate (no framework, no fixtures).
// Loads electron/main.js in a stubbed context so the real proof functions are tested.
const fs = require('fs'), vm = require('vm'), os = require('os'), path = require('path');
const crypto = require('crypto'), assert = require('assert');
const { LICENSE_CONFIG } = require('../js/core/license-data.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pos-license-'));
const noop = () => {};
const channels = [];
const app = {
  getPath: () => dir,
  whenReady: () => new Promise(() => {}),
  requestSingleInstanceLock: () => true,
  on: noop, getVersion: () => '0', getLocale: () => 'fr', isPackaged: true
};
const ipcMain = { handle: (c) => channels.push(c), on: noop, once: noop };
const ctx = vm.createContext({
  require: (m) => {
    if (m === 'electron') {
      return { app, BrowserWindow: function () {}, Menu: { setApplicationMenu: noop }, ipcMain, shell: {}, dialog: {} };
    }
    if (m === 'electron-updater') return { autoUpdater: { on: noop } };
    if (m === './server-api.js') return { ServerApi: function () {}, DEFAULT_PORT: 4040 };
    return require(m);
  },
  process, console, Buffer, setTimeout, setImmediate, clearTimeout, URL,
  __dirname: path.resolve(__dirname, '..', 'electron')
});
try {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'electron', 'main.js'), 'utf8'), ctx,
    { filename: 'electron/main.js' });

  const machine = ctx.machineCode();
  // Unsigned grandfathering proof must never grant access.
  assert.strictEqual(ctx.licenseProofValid({ legacyMigrated: true }), false, 'unsigned legacy proof must fail');
  assert.ok(!channels.includes('license-adopt-legacy'), 'legacy adopt IPC must not be registered');

  const keyFile = path.join(__dirname, 'license-private.pem');
  if (fs.existsSync(keyFile)) {
    const priv = crypto.createPrivateKey(fs.readFileSync(keyFile, 'utf8'));
    const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64url');
    const data = [LICENSE_CONFIG.tokenPrefix, b64('Boutique Test'), b64(machine)].join('.');
    const token = data + '.' + crypto.sign(null, Buffer.from(data, 'utf8'), priv).toString('base64url');
    assert.strictEqual(ctx.verifyLicenseToken('Boutique Test', machine, token), true, 'signed key must verify');
    assert.strictEqual(ctx.verifyLicenseToken('Autre Boutique', machine, token), false, 'shop name must match');
    const proof = ctx.writeLicenseProof({ shopName: 'Boutique Test', token });
    assert.strictEqual(ctx.licenseProofValid(ctx.readLicenseProof()), true, 'valid proof must pass');
    assert.strictEqual(ctx.licenseProofValid(Object.assign({}, proof, { machineCode: '0000-0000-0000-0000' })),
      false, 'proof from another machine must fail');
  }
  console.log('PASS - machine-bound licence gate');
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

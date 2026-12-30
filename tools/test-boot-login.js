// Runnable check: boot must never land on the PIN screen (no framework, no fixtures).
const fs = require('fs'), vm = require('vm'), assert = require('assert');

async function boot(users, session, fail) {
  const calls = { init: 0, lock: 0, changePin: 0 };
  const ctx = vm.createContext({
    window: {}, console: { log() {}, warn() {}, error() {} },
    document: { readyState: 'complete', addEventListener() {}, getElementById: () => null },
    sessionStorage: { getItem: () => (session ? '1' : null), setItem() {}, removeItem() {} },
    settings: {}, currentUser: null, db: null,
    openDB: async () => ({}),
    requireActivation: async () => { if (fail) throw new Error('boom'); return false; },
    createDefaultAdmin: async () => {},
    loadSettings: async () => { ctx.settings = { skipLoginEnabled: false }; },
    refreshSession: async () => {
      if (!session) return false;
      const u = users.find(x => x.active !== false);
      ctx.currentUser = { id: u.id, name: u.name, role: u.role, mustChangePin: u.mustChangePin };
      return true;
    },
    autoLoginAdmin: async () => {
      const u = users.find(x => x.role === 'admin' && x.active !== false) || users.find(x => x.active !== false);
      if (!u) return null;
      ctx.currentUser = { id: u.id, name: u.name, role: u.role, mustChangePin: u.mustChangePin };
      return ctx.currentUser;
    },
    applySettings() {}, initApp() { calls.init++; },
    showLockScreen() { calls.lock++; }, initButtonContext() {}, showChangePinModal() { calls.changePin++; }
  });
  vm.runInContext(fs.readFileSync('js/bootstrap/app-bootstrap.js', 'utf8'), ctx);
  await new Promise(r => setImmediate(r));
  return calls;
}

const REAL_USERS = [
  { id: 1, role: 'admin', name: 'Administrateur', pinHash: '$2b$10$dummyhash', isActive: true, mustChangePin: false },
  { id: 2, role: 'caissier', name: 'Caissier 1', pinHash: '$2b$10$dummyhash', isActive: true, mustChangePin: true }
];

(async () => {
  const a = await boot(REAL_USERS, false);
  assert.strictEqual(a.lock, 0, 'boot must not show the PIN screen');
  assert.strictEqual(a.init, 1, 'boot must open the app');

  const b = await boot(REAL_USERS, true);
  assert.strictEqual(b.lock, 0, 'restored session must not show the PIN screen');
  assert.strictEqual(b.init, 1);

  const c = await boot([], false);
  assert.strictEqual(c.lock, 1, 'no users at all is the only case that may show the lock screen');

  const d = await boot(REAL_USERS, false, true);
  assert.strictEqual(d.lock, 0, 'a boot error must not drop the user on the PIN screen');
  assert.strictEqual(d.init, 1, 'a boot error must still open the app');

  console.log('PASS - boot never asks for a PIN');
})().catch(e => { console.error(e); process.exitCode = 1; });

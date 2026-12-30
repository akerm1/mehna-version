// ============================================================
// VOLLAR POS — Electron main process
// Secure desktop shell around the browser-only POS:
//   - loadFile() on the existing index.html (no server needed)
//   - IndexedDB storage (unchanged, persists in userData)
//   - hardened webPreferences + anti-devtools + no menu
//   - single instance lock and navigation lockdown
// ============================================================

const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const os = require('os');
const crypto = require('crypto');
const { LICENSE_CONFIG, LICENSE_PUBLIC_KEY } = require('../js/core/license-data.js');
const { ServerApi, DEFAULT_PORT } = require('./server-api.js');

// Separate installation/userData from the original Vollar POS while keeping
// the same visible POS branding and desktop/Start Menu shortcut ("Vollar POS").
app.setPath('userData', path.join(app.getPath('appData'), 'vollar-pos-client'));

// === Licence: machine-bound Ed25519, checked here before the window loads ===
// The private key never leaves tools/keygen.js. No network call, no expiry.
const _licensePublicKey = crypto.createPublicKey({
    key: Buffer.from(LICENSE_PUBLIC_KEY, 'base64'),
    format: 'der',
    type: 'spki'
});
const LICENSE_PROOF_FILE = 'license.proof.json';
let _machineCode = null;

function _windowsMachineGuid() {
    try {
        if (process.platform !== 'win32') return '';
        const out = require('child_process').execSync(
            'reg query HKLM\\SOFTWARE\\Microsoft\\Cryptography /v MachineGuid',
            { encoding: 'utf8', windowsHide: true, timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }
        );
        const m = out.match(/MachineGuid\s+REG_SZ\s+(\S+)/i);
        return m ? m[1].trim().toLowerCase() : '';
    } catch (e) { return ''; }
}

// Stable across reboots/network changes: hardware/OS identity only (no volatile
// MAC, no userData secret), so a copied data folder cannot be reused as-is.
function machineCode() {
    if (_machineCode) return _machineCode;
    try {
        const cpus = os.cpus() || [];
        const cpu = (cpus[0] && cpus[0].model) || 'cpu';
        const mem = String(Math.round(os.totalmem() / (1024 * 1024 * 1024)));
        const seed = [os.platform(), os.arch(), cpu, mem, _windowsMachineGuid() || 'no-machine-guid'].join('|');
        _machineCode = crypto.createHash('sha256').update(seed).digest('hex')
            .slice(0, 16).toUpperCase().replace(/(.{4})/g, '$1-').replace(/-$/, '');
    } catch (err) {
        console.error('machineCode error:', err.message);
        _machineCode = '0000-0000-0000-0000';
    }
    return _machineCode;
}

function verifyLicenseToken(shopName, machine, token) {
    try {
        const parts = String(token || '').trim().split('.');
        if (parts.length !== 4 || parts[0] !== LICENSE_CONFIG.tokenPrefix) return false;
        const data = parts.slice(0, 3).join('.');
        const sig = Buffer.from(parts[3], 'base64url');
        if (!crypto.verify(null, Buffer.from(data, 'utf8'), _licensePublicKey, sig)) return false;
        const signedShop = Buffer.from(parts[1], 'base64url').toString('utf8');
        const signedMachine = Buffer.from(parts[2], 'base64url').toString('utf8');
        return signedShop === String(shopName || '').trim() &&
            signedMachine === String(machine || '').trim();
    } catch (err) {
        console.error('verifyLicenseToken error:', err.message);
        return false;
    }
}

function licenseProofPath() {
    return path.join(app.getPath('userData'), LICENSE_PROOF_FILE);
}

function readLicenseProof() {
    try {
        const dest = licenseProofPath();
        if (!fs.existsSync(dest)) {
            // First run of the separate install: reuse the machine-bound proof
            // from the original Vollar POS (no business data is shared).
            const src = path.join(app.getPath('appData'), 'vollar-pos', LICENSE_PROOF_FILE);
            const prev = JSON.parse(fs.readFileSync(src, 'utf8'));
            if (prev && prev.machineCode === machineCode() && verifyLicenseToken(prev.shopName, prev.machineCode, prev.token)) {
                fs.writeFileSync(dest, JSON.stringify(prev, null, 2), 'utf8');
            }
        }
        const proof = JSON.parse(fs.readFileSync(dest, 'utf8'));
        return proof && typeof proof === 'object' ? proof : null;
    } catch (err) {
        return null;
    }
}

function writeLicenseProof(fields) {
    const proof = {
        schema: 2,
        machineFormula: 2, // stable formula (no volatile MAC)
        shopName: String(fields.shopName || '').trim(),
        machineCode: machineCode(),
        token: String(fields.token || ''),
        activatedAt: fields.activatedAt || new Date().toISOString().split('T')[0]
    };
    try {
        fs.writeFileSync(licenseProofPath(), JSON.stringify(proof, null, 2), 'utf8');
        return proof;
    } catch (err) {
        console.error('writeLicenseProof error:', err.message);
        return null;
    }
}

function licenseProofValid(proof) {
    if (!proof || typeof proof !== 'object') return false;
    const current = machineCode();
    // Genuine proof bound to this (stable) machine.
    if (String(proof.machineCode || '') === current) {
        return verifyLicenseToken(proof.shopName, current, proof.token);
    }
    // Already migrated: bound to this machine after the volatile-MAC formula was removed.
    if (proof.migratedMachine === true && String(proof.boundMachineCode || '') === current) {
        return verifyLicenseToken(proof.shopName, proof.machineCode, proof.token);
    }
    // Old-formula proof (volatile MAC) only: accept a genuine signature once and
    // bind to the current stable machine. Never migrate formula-2 proofs — that
    // would let a copied proof be rebound on another PC.
    if (proof.machineFormula !== 2 && !proof.migratedMachine && verifyLicenseToken(proof.shopName, proof.machineCode, proof.token)) {
        try {
            const migrated = Object.assign({}, proof, {
                migratedMachine: true,
                boundMachineCode: current,
                migratedAt: new Date().toISOString().split('T')[0]
            });
            fs.writeFileSync(licenseProofPath(), JSON.stringify(migrated, null, 2), 'utf8');
        } catch (e) { /* accept in-memory; next launch will retry */ }
        return true;
    }
    return false;
}

// Auto-update (electron-updater) — only enabled for the installed NSIS app.
// The portable build cannot self-update (no installer to run).
const { autoUpdater } = require('electron-updater');
const IS_PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;

let mainWindow = null;
let serverApi = null;          // LAN server API (only when posMode === 'server')
let serverConfig = null;       // { posMode, serverUrl, serverPort, terminalId, syncAuthToken } from renderer
let _quitPending = false;      // a window close is being handled (shutdown backup running)
let _rendererReady = false;    // set when renderer signals quitReady
let _updateEnabled = true;     // renderer-driven pref (Mises à jour auto)
let _updatesEnabled = true;    // per-install master switch (Activer les mises à jour)
let _updatePending = false;    // an update has been downloaded
let _updateInstalling = false; // guards quitAndInstall re-entry
let _startupCheckDone = false;
let _crashPending = false;     // previous run did not quit cleanly (crash/power loss)

// Marker file lives in userData. A marker present at launch means the previous
// run was NOT shut down cleanly (crash, power loss, forced kill): it is written
// on every load and removed only after a confirmed clean-quit handshake.
function _markerFile() {
    return path.join(app.getPath('userData'), 'session.marker');
}
function _clearCrashMarker() {
    try {
        if (fs.existsSync(_markerFile())) fs.unlinkSync(_markerFile());
    } catch (e) { /* ignore */ }
}
function _stampCrashMarker() {
    try { fs.writeFileSync(_markerFile(), String(Date.now()), 'utf8'); } catch (e) { /* ignore */ }
}

// Only allow the renderer to read/write/delete the app's own backup/export
// files. Every bridge-written file in the app is named
// backup_<timestamp>.json (or backup_SHUTDOWN_<timestamp>.json); nothing else
// should ever be written through these channels.
function isAllowedDataFile(name) {
    if (typeof name !== 'string') return false;
    return /^(backup_|export_)[A-Za-z0-9._-]+\.json$/.test(name);
}

// IPC is only available to our own renderer windows (the main window, and any
// other window we load the same index.html into). File URLs are compared to
// our real entry point so another local file cannot impersonate it.
const APP_INDEX_FILE = path.join(__dirname, '..', 'index.html');
function _isOwnFileUrl(raw) {
    try {
        const u = new URL(raw);
        if (u.protocol !== 'file:') return false;
        let p = decodeURIComponent(u.pathname);
        if (/^\/[A-Za-z]:/.test(p)) p = p.slice(1); // file:///C:/...
        return path.resolve(p) === path.resolve(APP_INDEX_FILE);
    } catch (e) { return false; }
}
function _isOwnSender(event) {
    if (!event || !event.sender || event.sender.isDestroyed()) return false;
    if (mainWindow && event.sender === mainWindow.webContents) return true;
    const frame = event.senderFrame;
    return _isOwnFileUrl(frame && !frame.isDestroyed() ? frame.getURL() : event.sender.getURL());
}
function _secureHandle(channel, listener) {
    ipcMain.handle(channel, (event, ...args) => {
        if (!_isOwnSender(event)) {
            console.warn('[IPC] expéditeur refusé:', channel);
            return { ok: false, error: 'Expéditeur non autorisé' };
        }
        return listener(event, ...args);
    });
}

// === Main-process dialogs language (before the renderer loads) ===
const UI_LANGUAGE_FILE = 'ui-language.json';
const MAIN_DIALOG_TEXT = {
    fr: {
        debugTitle: 'Mode débogage refusé',
        debugMessage: 'Cette application ne peut pas être lancée avec le débogage à distance.',
        licenseTitle: 'Licence invalide',
        licenseMessage: code => 'Cette licence n\'est pas valide pour cet ordinateur.\n\n' +
            'Code machine : ' + code + '\n\n' +
            'Envoyez ce code et le nom du magasin à votre revendeur pour obtenir une clé.'
    },
    ar: {
        debugTitle: 'تم رفض وضع التصحيح',
        debugMessage: 'لا يمكن تشغيل هذا التطبيق مع التصحيح عن بُعد.',
        licenseTitle: 'ترخيص غير صالح',
        licenseMessage: code => 'هذا الترخيص غير صالح لهذا الحاسوب.\n\n' +
            'رمز الجهاز: ' + code + '\n\n' +
            'أرسل هذا الرمز واسم المتجر إلى موزّعك للحصول على مفتاح.'
    }
};
function getMainUiLanguage() {
    try {
        const raw = fs.readFileSync(path.join(app.getPath('userData'), UI_LANGUAGE_FILE), 'utf8');
        const saved = JSON.parse(raw);
        if (saved && (saved.language === 'ar' || saved.language === 'fr')) return saved.language;
    } catch (e) {}
    try {
        return String(app.getLocale() || '').toLowerCase().startsWith('ar') ? 'ar' : 'fr';
    } catch (e) {
        return 'fr';
    }
}
function mainDialogText() {
    return MAIN_DIALOG_TEXT[getMainUiLanguage()] || MAIN_DIALOG_TEXT.fr;
}
_secureHandle('ui-language', async (event, lang) => {
    const next = lang === 'ar' ? 'ar' : 'fr';
    try {
        fs.writeFileSync(path.join(app.getPath('userData'), UI_LANGUAGE_FILE),
            JSON.stringify({ language: next }), 'utf8');
        return { ok: true, language: next };
    } catch (e) {
        return { ok: false, language: getMainUiLanguage() };
    }
});

// Lock the app to a single instance.
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore();
            mainWindow.focus();
        }
    });
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: 1024,
        minHeight: 700,
        show: false,
        backgroundColor: '#1a1a2e',
        icon: path.join(__dirname, '..', 'build', 'icon.ico'),
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            devTools: !app.isPackaged, // packaged build: no DevTools; dev build keeps them
            webviewTag: false,         // no <webview> guest pages
            webSecurity: true,
            allowRunningInsecureContent: false,
            spellcheck: false
        }
    });

    // Remove the application menu entirely (removes "Toggle Developer Tools"
    // entry points) and drop any default accelerator shortcuts.
    Menu.setApplicationMenu(null);

    // Keep only the fullscreen toggle (F11). DevTools shortcuts (F12 /
    // Ctrl+Shift+I/J/C) are deliberately NOT handled: devTools:false above
    // keeps the inspector closed in the shipped app.
    mainWindow.webContents.on('before-input-event', (event, input) => {
        const key = input.key ? String(input.key).toLowerCase() : '';
        // F11 = fullscreen toggle (menu is null, so Electron has no default).
        if (key === 'f11' && input.type === 'keyDown') {
            event.preventDefault();
            mainWindow.setFullScreen(!mainWindow.isFullScreen());
        }
    });

    // Load the existing (browser-identical) entry point.
    mainWindow.loadFile(path.join(__dirname, '..', 'index.html'));

    // Crash-recovery marker: the flag is read at app startup (whenReady) BEFORE
    // the renderer can ask for it; here we only stamp our own marker so a crash
    // on THIS run is detected next time. The marker is removed only on a clean
    // quit (renderer-quit-ready) or an update relaunch.
    mainWindow.webContents.on('did-finish-load', () => {
        _stampCrashMarker();
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    // Shutdown backup handshake. Hooked on 'close' (fires BEFORE the window is
    // destroyed, so the renderer is still alive) — 'will-quit' fires only after
    // all windows are gone (mainWindow null), so a backup there can never work.
    mainWindow.on('close', (event) => {
        // Update restart: quitAndInstall closes the window itself — let it.
        if (_updateInstalling) return;
        if (_quitPending || !mainWindow || !mainWindow.webContents || mainWindow.webContents.isDestroyed()) return;
        event.preventDefault();
        _quitPending = true;

        // Generous fallback: a clean quit resolves in well under a second. The
        // longer window leaves room for the optional Telegram upload of the
        // shutdown backup (renderer caps that upload at ~10s).
        const FORCE_QUIT_MS = 15000;
        const timer = setTimeout(() => {
            // Renderer didn't respond in time — force quit (installing first).
            _quitPending = false;
            if (!installPendingUpdate()) app.exit(0);
        }, FORCE_QUIT_MS);

        ipcMain.once('renderer-quit-ready', (event) => {
            if (!_isOwnSender(event)) return;
            clearTimeout(timer);
            _quitPending = false;
            _clearCrashMarker(); // clean quit confirmed -> next launch sees no crash flag
            if (!installPendingUpdate()) app.exit(0);
        });

        try {
            // Signal the renderer to build and save the shutdown backup.
            mainWindow.webContents.send('app-quit');
        } catch (err) {
            clearTimeout(timer);
            _quitPending = false;
            app.exit(0);
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// Hard lockdown on any new web contents created by the renderer:
// no window.open, no navigation away from the packaged app pages.
app.on('web-contents-created', (event, contents) => {
    contents.on('will-navigate', (navEvent, url) => {
        const allowed = 'file://' + path.normalize(path.join(__dirname, '..'));
        if (!url.startsWith(allowed)) {
            navEvent.preventDefault();
        }
    });

    contents.setWindowOpenHandler(({ url }) => {
        // https:// links only (the app's WhatsApp support link). http://, file://
        // and every custom scheme are refused; no child Electron windows.
        try {
            if (new URL(url).protocol === 'https:') setImmediate(() => shell.openExternal(url));
        } catch (e) { /* invalid URL: ignore */ }
        return { action: 'deny' };
    });

    // No <webview> guest pages anywhere: strip them even if a renderer injects one.
    contents.on('will-attach-webview', (wvEvent) => wvEvent.preventDefault());

    // Keep NO web permissions: nothing in the app uses camera, microphone,
    // geolocation, notifications, clipboard-read, media or Bluetooth APIs —
    // folders/files/printer are reached through our own IPC handlers instead.
    contents.session.setPermissionRequestHandler((wc, permission, callback) => callback(false));
    contents.session.setPermissionCheckHandler(() => false);

    // Block any context-menu (inspect element, view source, copy of UI).
    contents.on('context-menu', (ctxEvent) => {
        ctxEvent.preventDefault();
    });
});

// Open the app's user-data folder (where IndexedDB / Local Storage live) in
// the OS file manager. Safe: it only ever reveals the local data directory.
_secureHandle('open-data-folder', async () => {
    const dir = app.getPath('userData');
    const err = await shell.openPath(dir);
    return { ok: !err, path: dir, error: err || null };
});

// Non-destructive: returns the userData path only (drive-warning checks use it).
_secureHandle('get-data-path', async () => {
    return { path: app.getPath('userData') };
});

// --- Printing: list system printers, silent print to the chosen one ---
_secureHandle('get-printers', async (event) => {
    try {
        const printers = await event.sender.getPrintersAsync();
        return { ok: true, printers: printers.map(p => p.deviceName || p.name).filter(Boolean) };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
});

_secureHandle('print-silent', async (event, cfg) => {
    const printer = cfg && cfg.printer ? String(cfg.printer) : undefined;
    const options = { silent: true, printBackground: true };
    if (printer) options.deviceName = printer;
    try {
        await new Promise((resolve, reject) => {
            event.sender.print(options, (success, reason) =>
                success ? resolve() : reject(new Error(reason || 'print failed')));
        });
        return { ok: true };
    } catch (e) {
        return { ok: false, error: String(e && e.message || e) };
    }
});

// Licence bridge: the renderer never picks the machine code itself.
_secureHandle('license-state', async () => {
    return { machineCode: machineCode(), proof: !!readLicenseProof() };
});

_secureHandle('license-activate', async (event, shopName, token) => {
    if (!verifyLicenseToken(shopName, machineCode(), token)) return { ok: false, error: 'invalid' };
    return writeLicenseProof({ shopName, token }) ? { ok: true } : { ok: false, error: 'write' };
});

// === File-system IPC handlers (used by hourly export + shutdown backup) ===

_secureHandle('pick-folder', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory']
    });
    if (result.canceled || !result.filePaths.length) return null;
    return { path: result.filePaths[0] };
});

_secureHandle('save-file', async (event, dirPath, fileName, content) => {
    // Atomic write: write to a .partial temp then rename over the final name.
    // A rename within the same directory is atomic on Windows, so a crash can
    // never leave a truncated backup at the final filename.
    let filePath = null;
    let tmp = null;
    try {
        if (!isAllowedDataFile(fileName)) {
            return { ok: false, error: 'Refused: file name not allowed (' + fileName + ')' };
        }
        filePath = path.join(dirPath, fileName);
        tmp = filePath + '.partial';
        await fs.promises.writeFile(tmp, content, 'utf8');
        await fs.promises.rename(tmp, filePath);
        return { ok: true, path: filePath };
    } catch (err) {
        if (tmp) { try { await fs.promises.unlink(tmp); } catch (e2) { /* ignore */ } }
        console.error('save-file error:', err);
        return { ok: false, error: err.message };
    }
});

_secureHandle('list-files', async (event, dirPath) => {
    try {
        const entries = await fs.promises.readdir(dirPath, { withFileTypes: false });
        const files = [];
        for (const name of entries) {
            try {
                const stat = await fs.promises.stat(path.join(dirPath, name));
                files.push({ name, mtime: stat.mtimeMs });
            } catch (e) { /* skip unreadable */ }
        }
        return { files };
    } catch (err) {
        return { files: [] };
    }
});

_secureHandle('delete-file', async (event, filePath) => {
    try {
        const name = path.basename(filePath);
        if (!isAllowedDataFile(name)) {
            return { ok: false, error: 'Refused: file name not allowed (' + name + ')' };
        }
        await fs.promises.unlink(filePath);
        return { ok: true };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

// Read one of the app's own backup files back (restore panel). Same guard as
// save/delete: only backup_/export_ .json basenames are ever readable.
_secureHandle('read-backup-file', async (event, dirPath, fileName) => {
    try {
        if (!isAllowedDataFile(fileName)) {
            return { ok: false, error: 'Refused: file name not allowed (' + fileName + ')' };
        }
        const content = await fs.promises.readFile(path.join(dirPath, fileName), 'utf8');
        return { ok: true, content };
    } catch (err) {
        return { ok: false, error: err.message };
    }
});

_secureHandle('get-desktop-path', async () => {
    return { path: app.getPath('desktop') };
});

// Downloads path (used to prune accumulated backup files in the OS Downloads
// folder when no dedicated export folder is configured).
_secureHandle('get-downloads-path', async () => {
    return { path: app.getPath('downloads') };
});

// Dedicated shutdown-backup folder on the Desktop ("Données du POS auto"),
// auto-created on every launch if missing. Skips the portable/read-only edge
// cases gracefully: if the folder cannot be created, returns the raw Desktop.
_secureHandle('get-auto-backup-folder', async () => {
    const desktop = app.getPath('desktop');
    const dir = path.join(desktop, 'Données du POS auto');
    try {
        await fs.promises.mkdir(dir, { recursive: true });
        return { path: dir };
    } catch (err) {
        console.error('get-auto-backup-folder error:', err);
        return { path: desktop };
    }
});

// === Telegram backup upload (desktop only) ===
// The Telegram Bot API sends no CORS headers, so uploads cannot be performed
// from the renderer — they run here in the main process (Node https). No
// external dependency: the multipart/form-data body is built by hand.
const TELEGRAM_TOKEN_RE = /^\d{6,}:[A-Za-z0-9_-]{20,}$/;

function telegramRequest(token, method, body, contentType) {
    return new Promise((resolve) => {
        if (!TELEGRAM_TOKEN_RE.test(String(token || ''))) {
            resolve({ ok: false, error: 'Invalid bot token' });
            return;
        }
        const data = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body || {}), 'utf8');
        const req = https.request({
            hostname: 'api.telegram.org',
            path: '/bot' + token + '/' + method,
            method: 'POST',
            headers: {
                'Content-Type': contentType || 'application/json',
                'Content-Length': data.length
            }
        }, (res) => {
            const chunks = [];
            res.on('data', (c) => chunks.push(c));
            res.on('end', () => {
                let parsed = null;
                try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { parsed = null; }
                if (parsed && parsed.ok) resolve({ ok: true, result: parsed.result });
                else resolve({ ok: false, error: (parsed && parsed.description) || ('HTTP ' + res.statusCode) });
            });
        });
        req.on('error', (err) => resolve({ ok: false, error: err.message }));
        req.setTimeout(30000, () => { req.destroy(new Error('Telegram timeout')); });
        req.write(data);
        req.end();
    });
}

function telegramMultipart(token, chatId, fileName, content, caption) {
    const boundary = '----SamtexTelegram' + Date.now().toString(16);
    const CRLF = '\r\n';
    function field(name, value) {
        return '--' + boundary + CRLF +
            'Content-Disposition: form-data; name="' + name + '"' + CRLF + CRLF +
            String(value) + CRLF;
    }
    let pre = field('chat_id', chatId);
    if (caption) pre += field('caption', caption);
    pre += '--' + boundary + CRLF +
        'Content-Disposition: form-data; name="document"; filename="' + fileName + '"' + CRLF +
        'Content-Type: application/json' + CRLF + CRLF;
    const post = CRLF + '--' + boundary + '--' + CRLF;
    const body = Buffer.concat([
        Buffer.from(pre, 'utf8'),
        Buffer.from(String(content || ''), 'utf8'),
        Buffer.from(post, 'utf8')
    ]);
    return { body, contentType: 'multipart/form-data; boundary=' + boundary };
}

_secureHandle('telegram-send-document', async (event, cfg) => {
    cfg = cfg || {};
    const fileName = String(cfg.fileName || '');
    if (!isAllowedDataFile(fileName)) {
        return { ok: false, error: 'Refused: file name not allowed (' + fileName + ')' };
    }
    const chatId = String(cfg.chatId || '').trim();
    if (!chatId) return { ok: false, error: 'Missing chat id' };
    const mp = telegramMultipart(cfg.token, chatId, fileName, cfg.content, cfg.caption);
    return telegramRequest(cfg.token, 'sendDocument', mp.body, mp.contentType);
});

_secureHandle('telegram-test', async (event, cfg) => {
    cfg = cfg || {};
    const chatId = String(cfg.chatId || '').trim();
    if (!chatId) return { ok: false, error: 'Missing chat id' };
    return telegramRequest(cfg.token, 'sendMessage', {
        chat_id: chatId,
        text: '✅ SamtexChabet POS — test Telegram réussi.'
    });
});

// Read the most recent chat that messaged the bot (used to auto-fill the chat
// id after the user sends /start to their bot). Returns needStart when no
// update is available yet.
_secureHandle('telegram-get-chat', async (event, cfg) => {
    cfg = cfg || {};
    const res = await telegramRequest(cfg.token, 'getUpdates', { limit: 100, timeout: 0 });
    if (!res.ok) return res;
    const updates = Array.isArray(res.result) ? res.result : [];
    for (let i = updates.length - 1; i >= 0; i--) {
        const u = updates[i] || {};
        const msg = u.message || u.edited_message || u.channel_post;
        if (msg && msg.chat && msg.chat.id != null) {
            return {
                ok: true,
                chatId: String(msg.chat.id),
                title: msg.chat.title || msg.chat.username || msg.chat.first_name || ''
            };
        }
    }
    return { ok: false, error: 'No chat found', needStart: true };
});

// === Silent auto-update (electron-updater) ===
// Updates are checked/downloaded/installed in the background from the private
// feed baked into this build. Nothing is ever sent to the renderer: no status,
// no toasts, no UI revealing the update source.
function sendUpdateStatus(state, info) {
    void state; void info;
}

function setupAutoUpdater() {
    if (IS_PORTABLE) return;

    autoUpdater.autoDownload = true;          // download as soon as available
    autoUpdater.autoInstallOnAppQuit = false; // install is gated by our shutdown handshake

    autoUpdater.on('checking-for-update', () => sendUpdateStatus('checking'));
    autoUpdater.on('update-available', (info) => sendUpdateStatus('available', { version: info.version }));
    autoUpdater.on('update-not-available', () => sendUpdateStatus('not-available'));
    autoUpdater.on('download-progress', (p) => sendUpdateStatus('downloading', { percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', (info) => {
        _updatePending = true;
        sendUpdateStatus('downloaded', { version: info.version });
    });
    autoUpdater.on('error', (err) => {
        console.error('autoUpdater error:', err && err.message);
        sendUpdateStatus('error', { message: err && err.message ? String(err.message) : 'update error' });
    });
}

function currentUpdateState() {
    return {
        portable: IS_PORTABLE,
        version: app.getVersion(),
        pending: _updatePending
    };
}

async function runUpdateCheck() {
    if (IS_PORTABLE) return 'unsupported';
    if (!_updatesEnabled) return 'disabled';
    try {
        // Respect the "Mises à jour auto" pref: if disabled, still report
        // availability but do not download unless the user forced a check.
        autoUpdater.autoDownload = _updateEnabled;
        await autoUpdater.checkForUpdates();
        return 'started';
    } catch (err) { sendUpdateStatus('error', { message: err && err.message ? String(err.message) : 'update error' }); return 'error'; }
}

_secureHandle('update-prefs', async (event, enabled) => {
    _updateEnabled = !!enabled;
    return currentUpdateState();
});

// Per-install update source: master switch ("Activer les mises à jour") plus
// the GitHub owner/repo to fetch updates from. Empty owner/repo keep the feed
// baked into the installer at build time (package.json build.publish).
_secureHandle('update-source', async (event, cfg) => {
    cfg = cfg || {};
    const wasEnabled = _updatesEnabled;
    _updatesEnabled = cfg.enabled !== false;
    const owner = typeof cfg.owner === 'string' ? String(cfg.owner).trim() : '';
    const repo = typeof cfg.repo === 'string' ? String(cfg.repo).trim() : '';
    if (owner && repo) {
        try {
            autoUpdater.setFeedURL({ provider: 'github', owner: owner, repo: repo });
        } catch (err) {
            console.error('setFeedURL error:', err && err.message);
        }
    }
    if (_updatesEnabled) {
        if (!_startupCheckDone) {
            // One-time startup check, once the renderer reports the master state.
            _startupCheckDone = true;
            if (_updateEnabled) {
                setTimeout(() => { if (_updatesEnabled) runUpdateCheck(); }, 5000);
            }
        } else if (!wasEnabled) {
            // Master switch flipped ON mid-session: give immediate feedback.
            setTimeout(() => runUpdateCheck(), 1500);
        }
    }
    return currentUpdateState();
});

_secureHandle('update-check', async () => {
    return runUpdateCheck();
});

_secureHandle('update-install', () => {
    _updatePending = true;
    return installPendingUpdate() ? 'installing' : 'no-update';
});

_secureHandle('update-state', () => currentUpdateState());

function installPendingUpdate() {
    if (_updatePending && !_updateInstalling && !IS_PORTABLE) {
        _updateInstalling = true;
        try {
            _clearCrashMarker(); // update relaunch is a controlled restart -> treat as clean
            autoUpdater.quitAndInstall(false, true);
            return true;
        } catch (err) {
            console.error('quitAndInstall error:', err);
        }
    }
    return false;
}

// Tells the renderer whether the PREVIOUS run crashed / was killed (i.e. the
// clean-quit marker was still present when this run started). One-shot: once
// reported, the flag is cleared so it is not surfaced again on refresh.
_secureHandle('get-crash-flag', async () => {
    const flag = _crashPending;
    _crashPending = false;
    return flag;
});

// Whether two paths live on the same volume/root drive. Used to warn the user
// when a backup folder sits on the same disk as the data it is protecting.
_secureHandle('same-drive', async (event, a, b) => {
    try {
        if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
        const ra = path.parse(path.resolve(a)).root;
        const rb = path.parse(path.resolve(b)).root;
        return !!(ra && rb && ra.toLowerCase() === rb.toLowerCase());
    } catch (e) {
        return false;
    }
});

// === LAN multi-PC server (server PC = source of truth) ===
// Renderer tells main its posMode/settings; main starts the HTTP server.
// All handlers below only accept our own renderer window.
function startServerIfNeeded() {
    if (!serverConfig || serverConfig.posMode !== 'server') return;
    if (serverApi) return; // already running
    const port = parseInt(serverConfig.serverPort || DEFAULT_PORT, 10) || DEFAULT_PORT;
    try {
        serverApi = new ServerApi(app.getPath('userData'), port);
        serverApi.start().then(st => {
            console.log('[server-api] started on port', st.port);
        }).catch(err => {
            console.error('[server-api] start failed:', err && err.message);
            serverApi = null;
        });
    } catch (err) {
        console.error('[server-api] init error:', err && err.message);
        serverApi = null;
    }
}

ipcMain.on('server-config', (event, config) => {
    if (!_isOwnSender(event)) return;
    serverConfig = config || {};
    if (serverConfig.posMode === 'server') startServerIfNeeded();
});

ipcMain.handle('pos-config', async (event) => {
    if (!_isOwnSender(event)) return { ok: false, error: 'unauthorized' };
    return { ok: true, config: serverConfig || { posMode: 'standalone' } };
});

ipcMain.on('server-set-products', (event, products) => {
    if (!_isOwnSender(event)) return;
    if (serverApi && serverApi.store) {
        serverApi.store.setProducts(products || []);
    }
});

ipcMain.handle('server-status', async (event) => {
    if (!_isOwnSender(event)) return { ok: false, error: 'unauthorized' };
    return {
        ok: true,
        running: !!serverApi,
        mode: serverConfig ? serverConfig.posMode : 'standalone',
        port: serverConfig ? serverConfig.serverPort : null,
    };
});

// === Shutdown backup (window 'close' handler in createWindow) ===
// NOTE: the handshake now lives on the BrowserWindow 'close' event (see
// createWindow). A will-quit handler cannot work: the window is already
// destroyed by the time will-quit fires, so the renderer is unreachable.

app.whenReady().then(() => {
    // Packaged build: refuse remote debugging. Chromium starts the CDP server
    // before JS runs, so stripping argv here would be too late — quit instead.
    // Dev builds (npm start) keep --inspect / --remote-debugging-port working.
    if (app.isPackaged && process.argv.some(a => /^--(remote-debugging-port|remote-debugging-pipe|inspect|inspect-brk|inspect-port)(=|$)/i.test(a))) {
        const txt = mainDialogText();
        dialog.showErrorBox(txt.debugTitle, txt.debugMessage);
        app.quit();
        return;
    }

    // Licence gate BEFORE the app window exists. A missing proof means a fresh
    // install (activation screen). An invalid proof is NOT a hard quit: show a
    // clear message and fall through to the activation screen so the user can
    // recover without deleting files.
    const proof = readLicenseProof();
    if (proof && !licenseProofValid(proof)) {
        const txt = mainDialogText();
        dialog.showErrorBox(txt.licenseTitle, txt.licenseMessage(machineCode()));
        try { fs.unlinkSync(licenseProofPath()); } catch (e) { /* ignore */ }
    }

    // Detect an abnormal shutdown from the PREVIOUS run (crash / power loss /
    // forced kill leave the marker behind; a clean quit removed it).
    try { _crashPending = fs.existsSync(_markerFile()); } catch (e) { _crashPending = false; }

    createWindow();
    setupAutoUpdater();
    // Silent startup check (no renderer wiring needed since the update UI is hidden).
    setTimeout(() => runUpdateCheck(), 5000);

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
});

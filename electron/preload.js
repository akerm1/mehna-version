// ============================================================
// VOLLAR POS — Electron preload
// Exposes a minimal, safe API to the renderer via contextBridge.
// All file-system access goes through the main process (IPC).
// ============================================================

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('vollarApp', {
    isDesktop: true,

    // Licence: machine code + proof state, and machine-bound activation.
    // Verification always runs in the main process (Node crypto).
    getLicenseState: () => ipcRenderer.invoke('license-state'),
    activateLicense: (shopName, token) =>
        ipcRenderer.invoke('license-activate', shopName, token),

    // Persist the UI language for main-process dialogs shown before the window.
    setUiLanguage: (lang) => ipcRenderer.invoke('ui-language', lang),

    // Open the app's user-data folder in the OS file manager.
    openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
    // The user-data path itself (no side effects).
    getDataPath: () => ipcRenderer.invoke('get-data-path'),

    // Silent printing to the last chosen system printer (empty = OS default).
    getPrinters: () => ipcRenderer.invoke('get-printers'),
    printSilent: (cfg) => ipcRenderer.invoke('print-silent', cfg || {}),

    // Pick a folder for hourly exports (shows native OS dialog).
    pickFolder: () => ipcRenderer.invoke('pick-folder'),

    // Write a file: returns { ok, path, error }.
    saveFile: (dirPath, fileName, content) =>
        ipcRenderer.invoke('save-file', dirPath, fileName, content),

    // List files in a directory: returns { files: [{name, mtime}] }.
    listFiles: (dirPath) => ipcRenderer.invoke('list-files', dirPath),

    // Delete a single file.
    deleteFile: (filePath) => ipcRenderer.invoke('delete-file', filePath),

    // Read one of the app's own backup files back (restore panel).
    readBackupFile: (dirPath, fileName) =>
        ipcRenderer.invoke('read-backup-file', dirPath, fileName),

    // Get the user's Desktop path for fallback saves.
    getDesktopPath: () => ipcRenderer.invoke('get-desktop-path'),
    // Get the OS Downloads path (used to prune fallback backup files).
    getDownloadsPath: () => ipcRenderer.invoke('get-downloads-path'),

    // Get/create the dedicated "Données du POS auto" folder on the Desktop
    // (used for shutdown backups).
    getAutoBackupFolder: () => ipcRenderer.invoke('get-auto-backup-folder'),

    // --- Telegram backup (desktop only) ---
    // Upload a backup_*.json file to Telegram via the main process.
    sendTelegramDocument: (cfg) => ipcRenderer.invoke('telegram-send-document', cfg || {}),
    // Send a test message to validate the bot token + chat id.
    telegramTest: (cfg) => ipcRenderer.invoke('telegram-test', cfg || {}),
    // Auto-detect the chat id from the bot's recent updates (getUpdates).
    telegramGetChat: (cfg) => ipcRenderer.invoke('telegram-get-chat', cfg || {}),

    // Crash recovery: true when the previous run did not quit cleanly.
    getCrashFlag: () => ipcRenderer.invoke('get-crash-flag'),
    // Whether two paths are on the same drive/volume (backup safety warning).
    sameDrive: (pathA, pathB) => ipcRenderer.invoke('same-drive', pathA, pathB),

    // --- Quit lifecycle (shutdown backup) ---
    // Listen for a quit signal from the main process.
    onAppQuit: (callback) => {
        ipcRenderer.on('app-quit', () => callback());
    },
    // Signal the main process that the renderer has finished its shutdown work.
    quitReady: () => ipcRenderer.send('renderer-quit-ready'),

    // --- Auto-update ---
    // Tell the main process whether auto-update is enabled (Mises à jour auto).
    setUpdateEnabled: (enabled) => ipcRenderer.invoke('update-prefs', !!enabled),
    // Per-install update source: master switch + GitHub owner/repo (Settings > Système).
    setUpdateSource: (cfg) => ipcRenderer.invoke('update-source', cfg || {}),
    // Force a check for updates now (Settings > Système).
    checkForUpdates: () => ipcRenderer.invoke('update-check'),
    // Install the downloaded update (restart).
    installUpdate: () => ipcRenderer.invoke('update-install'),
    // Current update state: { portable, version, pending }.
    getUpdateState: () => ipcRenderer.invoke('update-state'),
    // Subscribe to update status events; returns an unsubscribe function.
    onUpdateStatus: (callback) => {
        const listener = (event, payload) => callback(payload);
        ipcRenderer.on('update-status', listener);
        return () => ipcRenderer.removeListener('update-status', listener);
    },

    // --- LAN multi-PC (server / client mode) ---
    getPosConfig: () => ipcRenderer.invoke('pos-config'),
    // Tell main process this renderer's posMode/settings (server starts if needed).
    setServerConfig: (config) => ipcRenderer.send('server-config', config || {}),
    // Push products to the server store (server PC, after IndexedDB load).
    setServerProducts: (products) => ipcRenderer.send('server-set-products', products || []),
    // Current server running state.
    getServerStatus: () => ipcRenderer.invoke('server-status'),
});

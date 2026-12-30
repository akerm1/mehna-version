// ============================================================================
// js/core/network.js
// LAN multi-PC client network layer.
// - Reads products/stock from the server PC over HTTP.
// - Commits sales to the server (idempotent via clientSaleId).
// - Local IndexedDB outbox for offline sales; flushed on reconnect.
// - v1 offline policy: checkout BLOCKED when server unreachable.
// Exposes a global `posNetwork` object used by checkout/cart.
// ============================================================================
'use strict';

(function () {
    const STATE_STANDALONE = 'standalone';
    const STATE_CONNECTED = 'connected';
    const STATE_RECONNECTING = 'reconnecting';
    const STATE_OFFLINE = 'offline';

    const OUTBOX_STORE = 'outbox';
    const DEFAULT_PORT = 4040;
    const RECONNECT_BASE_MS = 2000;
    const RECONNECT_MAX_MS = 30000;

    let state = STATE_STANDALONE;
    let stateListeners = new Set();
    let reconnectTimer = null;
    let reconnectDelay = RECONNECT_BASE_MS;
    let terminalToken = '';      // issued by server during pairing
    let serverUrl = '';
    let terminalId = '';

    function notify() {
        stateListeners.forEach(fn => { try { fn(state); } catch (e) { /* ignore */ } });
    }

    function setState(next) {
        if (next === state) return;
        state = next;
        notify();
        if (next === STATE_OFFLINE) showToast(t('networkOffline'), 'warning');
        if (next === STATE_CONNECTED) {
            showToast(t('networkConnected'), 'success');
            reconnectDelay = RECONNECT_BASE_MS;
            flushOutbox();
        }
        if (next === STATE_RECONNECTING) showToast(t('networkReconnecting'), 'info');
    }

    function isClientMode() {
        return settings && settings.posMode === 'client';
    }

    function baseUrl() {
        if (!serverUrl) {
            const cfg = settings && settings.serverUrl ? String(settings.serverUrl) : '';
            serverUrl = cfg.replace(/\/+$/, '');
        }
        return serverUrl;
    }

    // ------------------------------------------------------------------
    // UUID (clientSaleId)
    // ------------------------------------------------------------------
    function genUuid() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        const rnd = (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function')
            ? crypto.getRandomValues(new Uint8Array(16))
            : Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
            const r = rnd.shift() || Math.floor(Math.random() * 16);
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    }

    // ------------------------------------------------------------------
    // HMAC-SHA256 signature (Web Crypto)
    // ------------------------------------------------------------------
    async function hmacSign(secret, message) {
        const key = await crypto.subtle.importKey(
            'raw',
            typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(secret) : enc(secret),
            { name: 'HMAC', hash: 'SHA-256' },
            false,
            ['sign']
        );
        const sig = await crypto.subtle.sign('HMAC', key, typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(message) : enc(message));
        const arr = Array.from(new Uint8Array(sig));
        return arr.map(b => b.toString(16).padStart(2, '0')).join('');
    }
    function enc(s) { // minimal TextEncoder fallback
        const b = [];
        for (let i = 0; i < s.length; i++) b.push(s.charCodeAt(i) & 0xff);
        return b;
    }

    // ------------------------------------------------------------------
    // Auth headers
    // ------------------------------------------------------------------
    async function authHeaders(method, path, bodyStr) {
        const ts = String(Date.now());
        const msg = method + ' ' + path + ' ' + ts;
        const sig = await hmacSign(terminalToken || syncAuthToken(), msg);
        return {
            'Authorization': 'Bearer ' + (terminalToken || syncAuthToken()),
            'X-Timestamp': ts,
            'X-Signature': sig,
            'X-Terminal-Id': terminalId || (settings && settings.terminalId || ''),
            'Content-Type': 'application/json',
        };
    }

    function syncAuthToken() {
        return settings && settings.syncAuthToken ? String(settings.syncAuthToken) : '';
    }

    // ------------------------------------------------------------------
    // HTTP fetch with auth + retry
    // ------------------------------------------------------------------
    async function request(method, path, body) {
        const url = baseUrl() + path;
        const headers = await authHeaders(method, path, body ? JSON.stringify(body) : '');
        const init = { method, headers };
        if (body) init.body = JSON.stringify(body);
        const res = await fetch(url, init);
        let data = null;
        try { data = await res.json(); } catch (e) { data = null; }
        if (!res.ok) {
            const err = new Error('HTTP ' + res.status);
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    // ------------------------------------------------------------------
    // Outbox (IndexedDB)
    // ------------------------------------------------------------------
    async function outboxGetAll() {
        try { return await dbGetAll(OUTBOX_STORE) || []; } catch (e) { return []; }
    }
    async function outboxPut(item) {
        try { await dbPut(OUTBOX_STORE, item); } catch (e) { console.error('[network] outboxPut', e); }
    }
    async function outboxDel(id) {
        try { await dbDelete(OUTBOX_STORE, id); } catch (e) { console.error('[network] outboxDel', e); }
    }

    async function enqueueOutbox(sale) {
        const item = {
            id: sale.clientSaleId || genUuid(),
            clientSaleId: sale.clientSaleId || genUuid(),
            terminalId: terminalId || (settings && settings.terminalId || ''),
            sale: sale,
            queuedAt: new Date().toISOString(),
            attempts: 0,
        };
        await outboxPut(item);
        return item;
    }

    async function flushOutbox() {
        if (!isClientMode()) return;
        const items = await outboxGetAll();
        for (const item of items) {
            item.attempts = (item.attempts || 0) + 1;
            try {
                const result = await commitSale(item.sale, true); // skip re-enqueue
                if (result.ok) {
                    await outboxDel(item.id);
                }
            } catch (e) {
                if (e.status === 409 && e.data && e.data.error === 'INSUFFICIENT_STOCK') {
                    // block: keep in outbox, don't retry endlessly
                    showToast(t('networkStockBlocked', { product: e.data.barcode }), 'error');
                    return;
                }
                if (e.status === 409 && e.data && e.data.duplicate) {
                    await outboxDel(item.id); // already committed, drop from outbox
                }
                // else: network error, keep in outbox for next flush
            }
        }
    }

    // ------------------------------------------------------------------
    // Public API
    // ------------------------------------------------------------------
    async function pair(serverUrlInput, pairingCode) {
        // Pairing: POST to server /pair with code -> receive { terminalId, token }
        // For v1, the server issues the token out-of-band (shown on server PC).
        // Client stores terminalId + token locally (userData via IndexedDB settings).
        serverUrl = serverUrlInput.replace(/\/+$/, '');
        try {
            const res = await fetch(serverUrl + '/pair', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ pairingCode, clientInfo: 'pos-client' }),
            });
            if (!res.ok) throw new Error('pair failed ' + res.status);
            const data = await res.json();
            if (data.ok && data.terminalId && data.token) {
                terminalId = data.terminalId;
                terminalToken = data.token;
                settings.terminalId = terminalId;
                settings.syncAuthToken = data.token;
                await dbPut('settings', { key: 'terminalId', value: terminalId });
                await dbPut('settings', { key: 'syncAuthToken', value: data.token });
                return { ok: true, terminalId };
            }
            throw new Error(data.error || 'pair rejected');
        } catch (e) {
            console.error('[network] pair error:', e);
            return { ok: false, error: e.message };
        }
    }

    function setTerminalFromSettings() {
        terminalId = settings && settings.terminalId ? String(settings.terminalId) : '';
        terminalToken = settings && settings.syncAuthToken ? String(settings.syncAuthToken) : '';
        serverUrl = settings && settings.serverUrl ? String(settings.serverUrl) : '';
    }

    async function health() {
        setTerminalFromSettings();
        if (!baseUrl()) return { ok: false, error: 'NO_SERVER_URL' };
        try {
            const data = await request('GET', '/health');
            return data;
        } catch (e) {
            return { ok: false, error: e.message };
        }
    }

    async function connect() {
        setTerminalFromSettings();
        if (!isClientMode()) { setState(STATE_STANDALONE); return { ok: true, mode: 'standalone' }; }
        if (!baseUrl() || !terminalToken) { setState(STATE_OFFLINE); return { ok: false, error: 'NOT_PAIRED' }; }
        try {
            const h = await health();
            if (h.ok) {
                setState(STATE_CONNECTED);
                if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
                return { ok: true };
            }
            throw new Error(h.error || 'no health');
        } catch (e) {
            setState(STATE_RECONNECTING);
            scheduleReconnect();
            return { ok: false, error: e.message };
        }
    }

    function scheduleReconnect() {
        if (reconnectTimer) return;
        reconnectTimer = setTimeout(async () => {
            reconnectTimer = null;
            const r = await connect();
            if (!r.ok) scheduleReconnect();
            else {
                // exponential backoff reset on success handled in connect()
            }
        }, reconnectDelay);
        reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
    }

    function onStateChange(cb) {
        stateListeners.add(cb);
        cb(state); // immediate
        return () => stateListeners.delete(cb);
    }

    function isConnected() {
        return state === STATE_CONNECTED;
    }

    async function fetchProducts() {
        const d = await request('GET', '/products');
        return d.ok ? d.products : [];
    }

    async function checkStock(barcode) {
        const d = await request('GET', '/stock?barcode=' + encodeURIComponent(barcode));
        return d.ok ? d : null;
    }

    // Commit sale to server. Idempotent: same clientSaleId -> returns existing receipt.
    async function commitSale(sale, skipEnqueue) {
        setTerminalFromSettings();
        if (!isConnected()) {
            // v1: block checkout when offline -> queue locally
            if (!skipEnqueue) {
                await enqueueOutbox(sale);
                setState(STATE_OFFLINE);
            }
            throw { status: 503, message: 'SERVER_UNREACHABLE', data: { queued: true } };
        }
        try {
            const d = await request('POST', '/sales', sale);
            return { ok: true, ...d };
        } catch (e) {
            if (e.status === 409 && e.data && e.data.error === 'INSUFFICIENT_STOCK') {
                setState(STATE_CONNECTED); // server is up, just stock issue
                throw e;
            }
            if (e.status === 409 && e.data && e.data.duplicate) {
                return { ok: true, duplicate: true, ...e.data };
            }
            // network error -> queue
            if (!skipEnqueue) await enqueueOutbox(sale);
            setState(STATE_RECONNECTING);
            scheduleReconnect();
            throw e;
        }
    }

    async function getSales(from, to) {
        const d = await request('GET', '/sales?' + new URLSearchParams({ from, to }).toString());
        return d.ok ? d.sales : [];
    }

    async function voidSale(saleId, reason, operatorPinHash) {
        const d = await request('POST', '/sales/' + encodeURIComponent(saleId) + '/void', { reason, operatorPinHash });
        return d.ok ? d : null;
    }

    // Expose globally
    window.posNetwork = {
        state: () => state,
        isConnected,
        isClientMode,
        onStateChange,
        connect,
        pair,
        health,
        fetchProducts,
        checkStock,
        commitSale,
        getSales,
        voidSale,
        flushOutbox,
        setTerminalFromSettings,
    };

    // Auto-connect when client mode and settings ready
    if (isClientMode()) {
        setTerminalFromSettings();
        connect();
    }

    // --- UI wiring (settings panel) ---
    function el(id) { return document.getElementById(id); }
    function setNetStatus(connected) {
        const dot = el('network-status-dot');
        const txt = el('network-status-text');
        if (!dot || !txt) return;
        if (connected) { dot.style.background = '#2ecc71'; txt.textContent = t('networkConnected'); }
        else { dot.style.background = '#e74c3c'; txt.textContent = t('networkOffline'); }
    }
    const btnPair = el('btn-network-pair');
    const btnCancel = el('btn-pairing-cancel');
    const pairBox = el('network-pairing-box');
    if (btnPair) {
        btnPair.addEventListener('click', async () => {
            const serverUrlInput = el('settings-server-url').value;
            const code = el('network-pairing-code').value;
            const fb = el('network-feedback');
            if (!serverUrlInput) { fb.textContent = t('networkPairingFailed'); fb.style.color = 'var(--danger)'; return; }
            fb.textContent = '';
            const r = await pair(serverUrlInput, code);
            if (r.ok) {
                pairBox.style.display = 'none';
                fb.textContent = t('networkPairingSuccess');
                fb.style.color = 'var(--success)';
                setTerminalFromSettings();
                connect();
            } else {
                fb.textContent = r.error || t('networkPairingFailed');
                fb.style.color = 'var(--danger)';
            }
        });
    }
    if (btnCancel) btnCancel.addEventListener('click', () => { pairBox.style.display = 'none'; });
    // show pairing box only in client mode
    if (isClientMode() && pairBox) {
        // toggle: show box when client mode, hide otherwise
    }
    // Periodic status refresh for the UI dot
    setInterval(async () => {
        if (!isClientMode()) return;
        try { const h = await health(); setNetStatus(h.ok); } catch (e) { setNetStatus(false); }
    }, 5000);
})();

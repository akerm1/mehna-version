// Global on-screen keyboard: one fixed button, one keypad for every section.
// Controllable from settings: oskEnabled / oskAutoOpen / oskHideOutside.
(function () {
    var KEY = 'visualKeypadOpen', CASH_KEY = 'visualCashHidden';
    var view = document.getElementById('view-checkout');
    var cash = document.querySelector('.fast-cash-block');
    var bar = document.querySelector('.checkout-action-bar-side');
    var received = document.getElementById('fast-received');
    var manual = document.getElementById('manual-barcode');
    var scan = document.getElementById('btn-manual-scan');

    var el = function (tag, cls, text) {
        var e = document.createElement(tag);
        e.className = cls || '';
        if (text) e.textContent = text;
        if (tag === 'button') e.type = 'button';
        e.append = function () {
            for (var i = 0; i < arguments.length; i++) if (arguments[i]) e.appendChild(arguments[i]);
            return e;
        };
        return e;
    };
    var ar = function () { return document.documentElement.dir === 'rtl'; };

    var fab = el('button', 'osk-fab', '⌨️');
    fab.setAttribute('aria-label', 'Clavier à l\'écran');
    document.body.appendChild(fab);

    var box = el('div', 'osk'), head = el('div', 'osk-head');
    var label = el('span'), screen = el('strong');
    var mode = el('button', 'osk-mode'), hide = el('button', 'osk-hide', '✕');
    var keys = el('div', 'osk-keys');
    screen.dir = 'ltr';
    head.append(label, screen, mode, hide);
    box.append(head, keys);
    box.hidden = true;
    document.body.appendChild(box);

    var toggle = null, cashBtn = null, cashHidden = false;
    try { cashHidden = localStorage.getItem(CASH_KEY) === '1'; } catch (e) {}
    if (cash && bar && received) {
        var tools = el('div', 'pay-tools');
        cashBtn = el('button', 'pay-tool');
        toggle = el('button', 'pay-tool');
        tools.append(cashBtn, toggle);
        bar.insertBefore(tools, bar.firstChild);
        toggle.onclick = function () { show(box.hidden, toggle); };
        cashBtn.onclick = function () {
            cashHidden = !cashHidden;
            try { localStorage.setItem(CASH_KEY, cashHidden ? '1' : '0'); } catch (e) {}
            paintCash();
            if (!cashHidden && target && target.id === 'manual-barcode' && !abc) select(received);
            fallback();
            place();
        };
    }

    var target = received, anchor = fab, buf = '', dirty = false, abc = false;
    var touched = [], savedModes = new Map();

    function cfg() { try { return (typeof settings !== 'undefined' && settings && settings.oskEnabled !== undefined) ? settings : (typeof settings !== 'undefined' ? settings : {}); } catch(e){ return {}; } }
    function oskEnabled() { return cfg()['oskEnabled'] !== false; }   // default on
    function oskAutoOpen() { return cfg()['oskAutoOpen'] !== false; } // default on
    function oskHideOutside() { return cfg()['oskHideOutside'] !== false; } // default on
    function oskSizeFactor() { var s = cfg()['oskSize'] || 'medium'; return s === 'small' ? 0.8 : s === 'large' ? 1.25 : 1; }

    function editable(i) {
        if (!i || !i.matches || !i.matches('input, textarea')) return false;
        if (i.id === 'scanner-receiver' || i.disabled || i.readOnly) return false;
        if (i.type && /^(hidden|checkbox|radio|button|submit|reset|file|password|image)$/.test(i.type)) return false;
        return i.getClientRects().length > 0;
    }
    function pickTarget() {
        var active = document.activeElement;
        if (editable(active)) return active;
        var all = document.querySelectorAll('input, textarea');
        for (var n = 0; n < all.length; n++) if (editable(all[n])) return all[n];
        return null;
    }
    function firstText() {
        var all = document.querySelectorAll('input[type="text"], input:not([type]), textarea');
        for (var n = 0; n < all.length; n++) if (editable(all[n])) return all[n];
        return null;
    }
    function mute(i) {
        if (!savedModes.has(i)) savedModes.set(i, i.getAttribute('inputmode'));
        touched.push(i);
        i.setAttribute('inputmode', 'none');
    }
    function unmuteAll() {
        touched.forEach(function (i) {
            var m = savedModes.get(i);
            if (m === null) i.removeAttribute('inputmode');
            else i.setAttribute('inputmode', m);
        });
        touched = [];
        savedModes.clear();
    }
    function paintCash() {
        if (!cash) return;
        cash.classList.toggle('cash-hidden', cashHidden);
        if (cashBtn) cashBtn.classList.toggle('on', !cashHidden);
        if (cashBtn) cashBtn.setAttribute('aria-pressed', !cashHidden);
        if (cashBtn) cashBtn.textContent = '💵 ' + (ar() ? 'نقدا' : 'Espèces');
        if (toggle) toggle.textContent = '⌨️ ' + (ar() ? 'لوحة' : 'Clavier');
        fab.textContent = '⌨️';
        fab.setAttribute('title', ar() ? 'لوحة المفاتيح' : 'Clavier à l\'écran');
        if (abc) draw();
    }
    function fallback() {
        if (cashHidden && target === received) select(manual);
    }
    function smartAbc(i) {
        // numeric input → digits mode; anything else → letters
        if (!i) return false;
        if (i.type === 'number' || i.matches('.qty-input, .reduced-price-input, #fast-received')) return false;
        return true;
    }
    function caption() {
        if (!target) return ar() ? 'إدخال' : 'Saisie';
        if (target === received) return ar() ? 'المبلغ المستلم' : 'Montant reçu';
        if (target.id === 'manual-barcode') return ar() ? 'الباركود' : 'Code-barres';
        if (target.classList.contains('qty-input')) return ar() ? 'الكمية' : 'Quantité';
        if (target.classList.contains('reduced-price-input')) return ar() ? 'السعر المخفض' : 'Prix réduit';
        return ar() ? 'إدخال' : 'Saisie';
    }
    function refresh() {
        label.textContent = caption();
        screen.textContent = buf || (target && target.value) || '0';
    }
    function send(type) {
        target.dispatchEvent(new Event(type, { bubbles: true }));
    }
    function commit() {
        if (dirty && target && target.isConnected && target !== received && target.id !== 'manual-barcode') {
            dirty = false;
            send('change');
        }
    }
    function select(input) {
        if (!input || input === target) return;
        commit();
        target = input;
        buf = '';
        dirty = false;
        if (!box.hidden) {
            mute(target);
            if (target.id !== 'manual-barcode' && target.type === 'number' && abc) { abc = false; draw(); }
            else if (target.id !== 'manual-barcode' && target.type !== 'number' && !abc) { abc = true; draw(); }
            refresh();
        }
    }
    function press(k) {
        if (!target || !target.isConnected || !editable(target)) {
            target = pickTarget();
            buf = '';
        }
        if (!target) return;
        if (k === 'OK') {
            if (target.id === 'manual-barcode' && scan) {
                scan.click();
                buf = '';
                target.value = '';
            } else commit();
            show(false);  // OK closes the keyboard
        } else {
            if (abc && target.type === 'number' && !/^[0-9⌫C.]$/.test(k)) return;
            if (k === 'C') buf = '';
            else if (k === '⌫') buf = (buf || target.value).slice(0, -1);
            else if (k === '.' && target.type === 'number' && buf.indexOf('.') !== -1) return;
            else buf += k;
            target.value = target.type === 'number' ? buf.replace(/\.$/, '') : buf;
            dirty = true;
            send('input');
        }
        refresh();
    }
    function draw() {
        var rows = !abc ? ['789', '456', '123', ['.', '0', '00']]
            : ar() ? ['1234567890', 'ضصثقفغعهخحجد', 'شسيبلاتنمكط', 'ئءؤرىةوزظذ']
            : ['1234567890', 'azertyuiop', 'qsdfghjklm', 'wxcvbn-é'];
        keys.textContent = '';
        keys.className = 'osk-keys' + (abc ? ' abc' : '');
        rows.concat([abc ? ['C', ' ', '⌫', 'OK'] : ['C', '⌫', 'OK']]).forEach(function (r) {
            var row = el('div', 'osk-row');
            Array.from(r).forEach(function (k) {
                var b = el('button', k === 'OK' ? 'ok' : k === ' ' ? 'space' : '', k === ' ' ? '␣' : k);
                b.onclick = function () { press(k); };
                row.appendChild(b);
            });
            keys.appendChild(row);
        });
        mode.textContent = abc ? '123' : 'ABC';
    }
    function place() {
        if (box.hidden) return;
        box.style.left = ''; box.style.bottom = ''; box.style.top = '';
        var w = Math.min(abc ? 520 : 360, window.innerWidth - 16);
        box.style.width = w + 'px';
        var h = box.getBoundingClientRect().height;
        var r = fab.getBoundingClientRect();
        // Always dock above the floating button (bottom-right, phone-style):
        // search/suggestion dropdowns live near their input (top/left of screen)
        // and #barcode-suggestions/.word-suggest paint above the keypad (z-index 200000).
        var bottom = Math.max(8, Math.min(window.innerHeight - r.top + 8, window.innerHeight - h - 8));
        var left = Math.max(8, Math.min(ar() ? r.left : r.right - w, window.innerWidth - w - 8));
        box.style.left = left + 'px';
        box.style.bottom = bottom + 'px';
    }
    function show(open, by) {
        if (!oskEnabled()) { fab.style.display = 'none'; box.hidden = true; return; }
        fab.style.display = '';
        if (open) anchor = by || fab;
        box.hidden = !open;
        if (open) fallback();
        fab.classList.toggle('on', open);
        fab.setAttribute('aria-pressed', open);
        if (toggle) toggle.classList.toggle('on', open);
        document.body.classList.toggle('osk-open', open);
        if (view) view.classList.toggle('osk-open', open);
        if (open) {
            if (!target || !target.isConnected || !editable(target)) target = pickTarget();
            fallback();
            if (target) mute(target);
            draw();
            refresh();
            box.style.transform = 'scale(' + oskSizeFactor() + ')';
            box.style.transformOrigin = 'bottom right';
            place();
        } else { commit(); unmuteAll(); }
        try { localStorage.setItem(KEY, open ? '1' : '0'); } catch (e) {}
    }
    function onInputEvent(e) {
        if (!oskEnabled() || !oskAutoOpen() || box.hidden === false) return;
        if (editable(e.target)) {
            target = e.target;
            // set smart mode before opening
            abc = smartAbc(target);
            draw();
            show(true, e.target);
        }
    }
    ['pointerdown', 'focusin'].forEach(function (type) {
        document.addEventListener(type, function (e) {
            onInputEvent(e);
            if (editable(e.target)) {
                if (!box.hidden) mute(e.target);
                select(e.target);
            }
        }, true);
    });
    box.addEventListener('pointerdown', function (e) { e.preventDefault(); });
    fab.onclick = function () { show(box.hidden, fab); };
    hide.onclick = function () { show(false); };
    mode.onclick = function () {
        abc = !abc;
        if (abc && target && target.type === 'number') select(target === received || target.id === 'manual-barcode' ? (manual || firstText()) : firstText());
        draw();
        refresh();
        place();
    };
    // click outside keypad + FAB → hide
    if (oskHideOutside()) {
        document.addEventListener('pointerdown', function (e) {
            if (box.hidden) return;
            var t = e.target;
            var inside = t === box || box.contains(t) || t === fab || fab.contains(t);
            if (!inside) show(false);
        }, true);
    }
    if (typeof MutationObserver === 'function') new MutationObserver(paintCash).observe(document.documentElement, { attributes: true, attributeFilter: ['dir'] });
    window.addEventListener('resize', place);
    if (typeof ResizeObserver === 'function') new ResizeObserver(place).observe(document.body);
    paintCash();
    var saved = false;
    try { saved = localStorage.getItem(KEY) === '1'; } catch (e) {}
    if (saved && oskEnabled()) show(true, fab);
    window.oskToggle = function (by) { show(box.hidden, by); };
    window.oskShow = show;
    window.oskPlace = place;
    window.applyOskSettings = function () {
        if (!oskEnabled()) { fab.style.display = 'none'; box.hidden = true; }
        else { fab.style.display = ''; box.style.transform = 'scale(' + oskSizeFactor() + ')'; box.style.transformOrigin = 'bottom right'; }
    };
})();

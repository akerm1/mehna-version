// Custom client dropdown with built-in search — replaces the native <select> UX.
// #customer-select stays the hidden source of truth (value + change event),
// so all existing code (transaction.js, updateCheckoutCustomerDisplay, ...) keeps working.
// NOTE: setupCustomerSelect() CLONES the select at runtime, so we always read
// DOM.customerSelect fresh and observe the stable parent (.customer-selector).
(function () {
    var wrap = document.getElementById('customer-dropdown');
    var btn = document.getElementById('customer-dropdown-btn');
    var panel = document.getElementById('customer-dropdown-panel');
    var search = document.getElementById('customer-dropdown-search');
    var list = document.getElementById('customer-dropdown-list');
    var label = document.getElementById('customer-dropdown-label');
    if (!wrap || !btn || !panel || !search || !list || !label) return;

    function sel() { return (typeof DOM !== 'undefined' && DOM && DOM.customerSelect) || document.getElementById('customer-select'); }

    function syncLabel() {
        var s = sel();
        if (!s) return;
        var opt = s.options ? s.options[s.selectedIndex] : null;
        var txt = opt ? (opt.textContent || '').trim() : '';
        if (txt === '') txt = '🔄 Client régulier';
        // The MutationObserver below watches this subtree: writing textContent fires it
        // again. Only assign when the text really changed, else infinite loop = frozen page.
        if (label.textContent !== txt) label.textContent = txt;
    }

    function build() {
        var s = sel();
        list.textContent = '';
        if (!s || !s.options) return;
        var term = (search.value || '').toLowerCase().trim();
        for (var i = 0; i < s.options.length; i++) {
            var o = s.options[i];
            var txt = (o.textContent || '').trim();
            if (term && txt.toLowerCase().indexOf(term) === -1) continue;
            var row = document.createElement('button');
            row.type = 'button';
            row.className = 'customer-dropdown-row' + (o.value === s.value ? ' active' : '');
            row.setAttribute('role', 'option');
            row.textContent = txt || '🔄 Client régulier';
            row.onclick = function (val) {
                return function () {
                    var cur = sel();
                    if (cur) {
                        cur.value = val;
                        cur.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    syncLabel();
                    close();
                };
            }(o.value);
            list.appendChild(row);
        }
        if (!list.children.length) {
            var empty = document.createElement('div');
            empty.className = 'customer-dropdown-empty';
            empty.textContent = (typeof t === 'function' ? t('classicSearchNoResult') : '') || 'Aucun résultat';
            list.appendChild(empty);
        }
    }

    function open() {
        build();
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        search.value = '';
        try { search.focus(); } catch (e) {}
    }
    function close() {
        panel.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
    }
    function isOpen() { return !panel.hidden; }

    btn.onclick = function (e) {
        e.stopPropagation();
        if (isOpen()) close(); else open();
    };
    search.addEventListener('input', build);
    search.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { e.preventDefault(); close(); }
        if (e.key === 'Enter') {
            var first = list.querySelector('.customer-dropdown-row');
            if (first) { e.preventDefault(); first.click(); }
        }
    });
    document.addEventListener('pointerdown', function (e) {
        if (!isOpen()) return;
        if (wrap.contains(e.target)) return;
        close();
    }, true);
    // Keep label in sync: options repopulated / select cloned by setupCustomerSelect()
    var parent = wrap.parentNode;
    if (parent && typeof MutationObserver === 'function') {
        new MutationObserver(syncLabel).observe(parent, { childList: true, subtree: true, characterData: true });
    }
    syncLabel();
    window.syncCustomerDropdownLabel = syncLabel;
})();

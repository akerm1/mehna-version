/* ============================================================
   Session de caisse — ouverture, mouvements, clôture (écart), X
   Nouveau module lisible, chargé en fin de index.html.
   ============================================================ */
(function () {
  'use strict';

  var STORE = 'cashsessions';
  // Sens d'un mouvement sur le tiroir-caisse.
  var DIRECTION = {
    'in': 1, 'sale': 1, 'debt': 1, 'layaway_deposit': 1, 'layaway_settle': 1,
    'out': -1, 'expense': -1, 'refund': -1
  };

  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function r2(v) { return Math.round(n(v) * 100) / 100; }
  function $(id) { try { return document.getElementById(id); } catch (e) { return null; } }
  function esc(v) { try { return escapeHtml(String(v == null ? '' : v)); } catch (e) { return String(v == null ? '' : v); } }
  function cur() { try { return (settings && getCurrency()) || 'DA'; } catch (e) { return 'DA'; } }
  function money(v) { try { return formatPrice(n(v)) + ' ' + cur(); } catch (e) { return n(v).toFixed(2) + ' ' + cur(); } }
  // settings.cashSessionEnabled (Caisse settings): off = no session writes at all.
  function cashEnabled() { try { return settings.cashSessionEnabled !== false; } catch (e) { return true; } }
  function userInfo() {
    var out = { id: null, name: null };
    try { if (typeof currentUser !== 'undefined' && currentUser) { out.id = currentUser.id; out.name = currentUser.name; } } catch (e) {}
    return out;
  }

  function expectedOf(session) {
    var total = n(session && session.openingFloat);
    var mv = (session && session.movements) || [];
    for (var i = 0; i < mv.length; i++) {
      var dir = DIRECTION[mv[i] && mv[i].type];
      if (dir === undefined) dir = 1;
      total += dir * n(mv[i] && mv[i].amount);
    }
    return total;
  }

  async function getOpenSession() {
    var all = [];
    try { all = await dbGetAll(STORE); } catch (e) { all = []; }
    for (var i = 0; i < (all || []).length; i++) {
      if (all[i] && all[i].status === 'open') return all[i];
    }
    return null;
  }

  function sumType(session, type) {
    var mv = (session && session.movements) || [], t = 0;
    for (var i = 0; i < mv.length; i++) if (mv[i] && mv[i].type === type) t += n(mv[i].amount);
    return t;
  }

  // ------------------------------------------------------------
  // Écriture
  // ------------------------------------------------------------
  async function openSession() {
    if (!cashEnabled()) return null;
    var existing = await getOpenSession();
    if (existing) return existing;
    var u = userInfo();
    var session = {
      openedAt: new Date().toISOString(),
      openedBy: u.id,
      openedByName: u.name,
      openingFloat: r2(n(($('cash-open-float') || {}).value)),
      status: 'open',
      movements: []
    };
    try {
      session.id = await dbPut(STORE, session);
    } catch (e) {
      console.error('[cash] open', e);
      showToast(t('cashOpenFailed'), 'error');
      return null;
    }
    if (typeof logAudit === 'function') {
      try { await logAudit('CASH_SESSION_OPENED', (t("receipt.171c437e") + " ") + session.openingFloat + ' ' + cur()); } catch (e) {}
    }
    showToast(t('cashOpenToast'), 'success');
    renderCashView();
    return session;
  }

  async function logCashMovement(type, amount, label, ref) {
    if (!cashEnabled()) return null;
    var amt = r2(n(amount));
    if (!(amt > 0)) return null;
    var session = await getOpenSession();
    if (!session) return null; // pas de session ouverte : on ne bloque rien
    var u = userInfo();
    session.movements = session.movements || [];
    session.movements.push({
      ts: new Date().toISOString(),
      type: type,
      amount: amt,
      label: label || '',
      ref: ref == null ? null : ref,
      userId: u.id,
      userName: u.name
    });
    try { await dbPut(STORE, session); } catch (e) { console.error('[cash] movement', e); }
    try { if (window.currentView === 'cash') renderCashView(); } catch (e) {}
    return session;
  }

  async function closeSession() {
    if (!cashEnabled()) return;
    var session = await getOpenSession();
    if (!session) return;
    var counted = r2(n(($('cash-count') || {}).value));
    var expected = r2(expectedOf(session));
    var diff = r2(counted - expected);
    var u = userInfo();
    session.status = 'closed';
    session.closedAt = new Date().toISOString();
    session.closedBy = u.id;
    session.closedByName = u.name;
    session.countedCash = counted;
    session.expectedCash = expected;
    session.difference = diff;
    try {
      await dbPut(STORE, session);
    } catch (e) {
      console.error('[cash] close', e);
      showToast(t('cashCloseFailed'), 'error');
      return;
    }
    if (typeof logAudit === 'function') {
      try { await logAudit('CASH_SESSION_CLOSED', (t("cash.5e3bd350") + " ") + expected + (" " + t("cash.44f8b385") + " ") + counted + (" " + t("cash.e842f628") + " ") + diff); } catch (e) {}
    }
    if (typeof createAutoBackup === 'function') { try { await createAutoBackup(); } catch (e) {} }
    showToast(t('cashClosedToast', { diff: money(diff) }), Math.abs(diff) > 0.009 ? 'warning' : 'success');
    renderCashView();
  }

  // ------------------------------------------------------------
  // Rendu
  // ------------------------------------------------------------
  // Petite pastille "?" : réutilise le système d'aide des dépenses (expenseHelpToggle).
  function help(key) {
    return '<span class="expense-help expense-help--inline" onclick="expenseHelpToggle(this)" data-help-key="' + key + '">?</span>';
  }

  function openFormHtml() {
    return '' +
      '<div class="cash-card">' +
        '<h4>' + t('cashNoSession') + '</h4>' +
        '<div class="form-group">' +
          '<label for="cash-open-float">' + t('cashOpeningFloat') + '</label>' +
          '<input type="number" id="cash-open-float" step="any" min="0" value="0">' +
        '</div>' +
        '<button class="btn btn-primary" data-action="cash-open">' + t('cashOpenBtn') + '</button>' + help('cashHelpOpen') +
      '</div>';
  }

  function sessionHtml(s) {
    var expected = expectedOf(s);
    var rows = '';
    var mv = s.movements || [];
    for (var i = mv.length - 1; i >= 0 && i >= mv.length - 200; i--) {
      var m = mv[i];
      var dir = DIRECTION[m.type]; if (dir === undefined) dir = 1;
      rows += '<tr>' +
        '<td>' + esc(new Date(m.ts).toLocaleString()) + '</td>' +
        '<td>' + esc(t('cashType_' + m.type) === 'cashType_' + m.type ? m.type : t('cashType_' + m.type)) + '</td>' +
        '<td>' + esc(m.label || '') + '</td>' +
        '<td style="text-align:right;color:' + (dir > 0 ? 'var(--success)' : 'var(--danger)') + ';">' +
          (dir > 0 ? '+' : '-') + money(m.amount) + '</td>' +
        '</tr>';
    }
    if (!rows) rows = '<tr><td colspan="4" style="text-align:center;color:#999;padding:18px;">' + t('cashNoMovements') + '</td></tr>';

    return '' +
      '<div class="cash-kpis">' +
        '<div class="cash-kpi"><span>' + t('cashOpeningFloatLabel') + '</span><strong>' + money(s.openingFloat) + '</strong></div>' +
        '<div class="cash-kpi"><span>' + t('cashSales') + '</span><strong>' + money(sumType(s, 'sale')) + '</strong></div>' +
        '<div class="cash-kpi"><span>' + t('cashDebts') + '</span><strong>' + money(sumType(s, 'debt')) + '</strong></div>' +
        '<div class="cash-kpi"><span>' + t('cashLayaways') + '</span><strong>' + money(sumType(s, 'layaway_deposit') + sumType(s, 'layaway_settle')) + '</strong></div>' +
        '<div class="cash-kpi"><span>' + t('cashIn') + '</span><strong>' + money(sumType(s, 'in')) + '</strong></div>' +
        '<div class="cash-kpi"><span>' + t('cashOut') + '</span><strong>' + money(sumType(s, 'out') + sumType(s, 'expense') + sumType(s, 'refund')) + '</strong></div>' +
        '<div class="cash-kpi cash-kpi-total"><span>' + t('cashExpected') + '</span><strong>' + money(expected) + '</strong></div>' +
      '</div>' +
      '<p style="font-size:13px;color:#777;margin:6px 0 16px;">' +
        esc(t('cashOpenedAt')) + ' ' + esc(new Date(s.openedAt).toLocaleString()) +
        (s.openedByName ? ' — ' + esc(s.openedByName) : '') + '</p>' +

      '<div class="cash-actions">' +
        '<div class="cash-form-row">' +
          '<input type="number" id="cash-move-amount" step="any" min="0" placeholder="' + t('cashAmount') + '">' +
          '<input type="text" id="cash-move-label" placeholder="' + t('cashLabel') + '">' +
          '<button class="btn btn-success btn-sm" data-action="cash-in">' + t('cashInBtn') + '</button>' + help('cashHelpIn') +
          '<button class="btn btn-warning btn-sm" data-action="cash-out">' + t('cashOutBtn') + '</button>' + help('cashHelpOut') +
        '</div>' +
        '<div class="cash-form-row">' +
          '<input type="number" id="cash-count" step="any" min="0" placeholder="' + t('cashCount') + '">' +
          '<button class="btn btn-primary btn-sm" data-action="cash-close">' + t('cashCloseBtn') + '</button>' + help('cashHelpClose') +
          '<button class="btn btn-secondary btn-sm" data-action="cash-x">' + t('cashXReport') + '</button>' + help('cashHelpX') +
        '</div>' +
      '</div>' +

      '<h4 style="margin:18px 0 8px;">' + t('cashMovements') + '</h4>' +
      '<div class="table-wrap" style="max-height:340px;"><table><thead><tr>' +
        '<th>' + t('cashTypeHead') + '</th><th>' + t('cashTime') + '</th>' +
        '<th>' + t('cashLabel') + '</th><th style="text-align:right;">' + t('cashAmount') + '</th>' +
      '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  async function renderCashView() {
    var panel = $('cash-panel');
    if (!panel) return;
    var session = null;
    try { session = await getOpenSession(); } catch (e) {}
    panel.innerHTML = session ? sessionHtml(session) : openFormHtml();
  }

  // ------------------------------------------------------------
  // Rapport X (session en cours)
  // ------------------------------------------------------------
  function printReport(session) {
    var expected = expectedOf(session);
    var lang = (typeof getCurrentLanguage === 'function') ? getCurrentLanguage() : 'fr';
    var rtl = (typeof isRtlLanguage === 'function') && isRtlLanguage(lang);
    var dir = rtl ? 'rtl' : 'ltr';
    var locale = (typeof getLocale === 'function') ? getLocale() : undefined;
    var font = rtl ? "'Segoe UI', Tahoma, 'Noto Sans Arabic', Arial, sans-serif" : 'Arial, sans-serif';
    var html = '<!doctype html><html lang="' + esc(lang) + '" dir="' + dir + '"><head><meta charset="utf-8"><title>' + esc(t('cashXReport')) + '</title>' +
      '<style>body{font-family:' + font + ';font-size:12px;padding:12px;line-height:1.4;}h2{text-align:center;margin:0 0 4px;}table{width:100%;border-collapse:collapse;margin-top:8px;}td,th{border-bottom:1px solid #ccc;padding:3px 4px;text-align:start;}.r{text-align:end;}</style>' +
      '</head><body>' +
      '<h2>' + esc(t('cashXReport')) + '</h2>' +
      '<div style="text-align:center;">' + esc(typeof getShopName === 'function' ? getShopName() : '') + '</div>' +
      '<div style="text-align:center;">' + esc(new Date(session.openedAt).toLocaleString(locale)) + (session.openedByName ? ' — ' + esc(session.openedByName) : '') + '</div>' +
      '<table><tr><td>' + t('cashOpeningFloatLabel') + '</td><td class="r">' + money(session.openingFloat) + '</td></tr>' +
      '<tr><td>' + t('cashSales') + '</td><td class="r">' + money(sumType(session, 'sale')) + '</td></tr>' +
      '<tr><td>' + t('cashDebts') + '</td><td class="r">' + money(sumType(session, 'debt')) + '</td></tr>' +
      '<tr><td>' + t('cashLayaways') + '</td><td class="r">' + money(sumType(session, 'layaway_deposit') + sumType(session, 'layaway_settle')) + '</td></tr>' +
      '<tr><td>' + t('cashIn') + '</td><td class="r">' + money(sumType(session, 'in')) + '</td></tr>' +
      '<tr><td>' + t('cashOut') + '</td><td class="r">' + money(sumType(session, 'out') + sumType(session, 'expense') + sumType(session, 'refund')) + '</td></tr>' +
      '<tr><td><strong>' + t('cashExpected') + '</strong></td><td class="r"><strong>' + money(expected) + '</strong></td></tr>' +
      '</table></body></html>';
    try {
      var f = document.createElement('iframe');
      f.style.position = 'fixed'; f.style.left = '-9999px'; f.style.top = '0';
      f.style.width = '0'; f.style.height = '0'; f.style.border = '0';
      f.onload = function () {
        try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { console.error('[cash] print', e); }
        setTimeout(function () { try { f.remove(); } catch (e) {} }, 1500);
      };
      f.srcdoc = html;
      document.body.appendChild(f);
    } catch (e) { console.error('[cash] print', e); }
  }

  // ------------------------------------------------------------
  // Écouteurs (délégation : le panneau est re-rendu en permanence)
  // ------------------------------------------------------------
  function onPanelClick(ev) {
    var el = ev && ev.target;
    while (el && el !== document.body && !(el.dataset && el.dataset.action)) el = el.parentNode;
    if (!el || !el.dataset) return;
    var action = el.dataset.action;
    if (action === 'cash-open') { openSession(); }
    else if (action === 'cash-in' || action === 'cash-out') {
      var amtEl = $('cash-move-amount'), labelEl = $('cash-move-label');
      var amount = r2(n(amtEl && amtEl.value));
      if (!(amount > 0)) { showToast(t('cashAmountRequired'), 'warning'); return; }
      logCashMovement(action === 'cash-in' ? 'in' : 'out', amount, (labelEl && labelEl.value) || '').then(function (s) {
        if (s) { showToast(t('cashMovementSaved'), 'success'); if (amtEl) amtEl.value = ''; if (labelEl) labelEl.value = ''; renderCashView(); }
      });
    }
    else if (action === 'cash-close') {
      var countEl = $('cash-count');
      if (!countEl || countEl.value === '') { showToast(t('cashCountRequired'), 'warning'); return; }
      getOpenSession().then(function (s) {
        if (!s) return;
        var expected = r2(expectedOf(s)), counted = r2(n(countEl.value));
        var msg = t('cashCloseConfirm', { counted: money(counted), expected: money(expected), diff: money(counted - expected) });
        var go = (typeof showConfirm === 'function') ? showConfirm(msg) : Promise.resolve(true);
        return go.then(function (yes) { if (yes) closeSession(); });
      });
    }
    else if (action === 'cash-x') {
      getOpenSession().then(function (s) { if (s) printReport(s); });
    }
  }

  // Modal popup controls
  function openCashSessionModal() {
    var modal = $('cash-session-modal');
    if (modal) { modal.classList.add('active'); }
    renderCashView();
  }
  function closeCashSessionModal() {
    var modal = $('cash-session-modal');
    if (modal) { modal.classList.remove('active'); }
  }
  window.openCashSessionModal = openCashSessionModal;
  window.closeCashSessionModal = closeCashSessionModal;

  var panel = $('cash-panel');
  if (panel && panel.addEventListener) panel.addEventListener('click', onPanelClick);

  // ------------------------------------------------------------
  // API globale
  // ------------------------------------------------------------
  window.getOpenCashSession = getOpenSession;
  window.cashExpectedOf = function (s) { return r2(expectedOf(s)); };
  window.logCashMovement = logCashMovement;
  window.__logCashSale = function (info) {
    if (!info) return Promise.resolve(null);
    var method = String(info.method || 'especes');
    if (method !== 'especes' && method !== 'cash') return Promise.resolve(null);
    var effect = r2(n(info.paid) - n(info.changeDue));
    if (!(effect > 0)) return Promise.resolve(null);
    return logCashMovement('sale', effect, t('cashTypeSale') + ' #' + (info.saleId || ''), info.saleId);
  };
  window.renderCashView = renderCashView;

  // ------------------------------------------------------------
  // Auto-test (exécuté au chargement, attrapé par tools/verify.js)
  // ------------------------------------------------------------
  (function selfTest() {
    var sample = {
      openingFloat: 1000,
      movements: [
        { type: 'sale', amount: 500 },
        { type: 'out', amount: 200 },
        { type: 'debt', amount: 50 }
      ]
    };
    var got = r2(expectedOf(sample));
    if (got !== 1350) throw new Error('[cash] self-test attendu 1350, obtenu ' + got);
  })();
})();

/* ============================================================
   Expenses view redesign overlay
   Loaded after js/expenses/expenses.js. Replaces the rendering,
   filtering, recurrence-manager and category-storage layer while
   keeping the original module as the data/back-compat base.

   All function names intentionally match the ones exported by
   expenses.js so the shared global scope resolves to this version.
   ============================================================ */
(function () {
  'use strict';

  var CATEGORY_SETTINGS_KEY = 'expenseCategories';
  var LEGACY_CATEGORY_KEY = 'vollar_exp_categories';
  var _categoriesCache = null;
  var _categoriesLoadedFromDb = false;
  var _chartDays = 14;

  var BASE_CATEGORIES = (typeof EXPENSE_CATEGORIES !== 'undefined' && Array.isArray(EXPENSE_CATEGORIES))
    ? EXPENSE_CATEGORIES.slice()
    : [t("expense.e3828148"), t("expense.b1f912ef"), t("expense.76e713d3"), t("expense.64387202"), t("expense.9855aa5a"), t("expense.c10d76c9"), t("expense.2c998325"), t("common.94de303b"), t("expense.4588d193"), t("expense.7e96ac10"), t("expense.0db809cc"), t("variantTypeOther")];

  var PAYMENT_ALIASES = {
    especes: 'especes', espece: 'especes', cash: 'especes', especesliquide: 'especes',
    carte: 'carte', card: 'carte', cartebancaire: 'carte',
    virement: 'virement', transfer: 'virement', virementbancaire: 'virement',
    cheque: 'cheque', check: 'cheque',
    credit: 'credit', creditclient: 'credit',
    ccp: 'ccp', baridimob: 'baridimob'
  };

  /* ---------------- small helpers ---------------- */

  function byId(id) { return document.getElementById(id); }

  function val(id) { var el = byId(id); return el ? String(el.value || '') : ''; }

  function can(perm) {
    return typeof hasPermission !== 'function' || hasPermission(perm);
  }

  function guard(perm) {
    if (can(perm)) return true;
    if (typeof showToast === 'function') showToast(t('accessDenied'), 'error');
    return false;
  }

  function currency() { return typeof getCurrency === 'function' ? getCurrency() : 'DA'; }

  function money(n) { return formatPrice(Number(n) || 0) + ' ' + currency(); }

  function norm(v) {
    return String(v == null ? '' : v)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');
  }

  function jsArg(id) {
    if (typeof id === 'number' && isFinite(id)) return String(id);
    return "'" + String(id == null ? '' : id).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/</g, '\\x3c') + "'";
  }

  function dateLabel(key) {
    if (!key) return '—';
    var d = new Date(key + 'T12:00:00');
    if (isNaN(d.getTime())) return String(key);
    return d.toLocaleDateString(getLocale(), { day: '2-digit', month: 'short', year: '2-digit' });
  }

  function amountOf(e) { return parseFloat(e && e.amount) || 0; }

  function todayKey() { return _expenseDateKey(); }

  /* ---------------- categories (IndexedDB + localStorage mirror) ---------------- */

  function readLegacyCategories() {
    try {
      var raw = localStorage.getItem(LEGACY_CATEGORY_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch (e) { return []; }
  }

  function writeLegacyCategories(list) {
    try { localStorage.setItem(LEGACY_CATEGORY_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function _getCustomCategories() {
    if (!Array.isArray(_categoriesCache)) _categoriesCache = readLegacyCategories();
    return _categoriesCache.slice();
  }

  function _getAllCategories() {
    var base = (typeof EXPENSE_CATEGORIES !== 'undefined' && Array.isArray(EXPENSE_CATEGORIES))
      ? EXPENSE_CATEGORIES.slice()
      : [t('expense.e3828148'), t('expense.b1f912ef'), t('expense.76e713d3'), t('expense.64387202'), t('expense.9855aa5a'), t('expense.c10d76c9'), t('expense.2c998325'), t('common.94de303b'), t('expense.4588d193'), t('expense.7e96ac10'), t('expense.0db809cc'), t('variantTypeOther')];
    var list = base.slice();
    _getCustomCategories().forEach(function (c) {
      if (list.indexOf(c) === -1) list.push(c);
    });
    return list;
  }

  function _saveCustomCategories(list) {
    _categoriesCache = Array.isArray(list) ? list.slice() : [];
    writeLegacyCategories(_categoriesCache);
    try {
      if (typeof dbPut === 'function') {
        dbPut('settings', { key: CATEGORY_SETTINGS_KEY, value: _categoriesCache.slice() }).catch(function (e) {
          console.warn('save expense categories error:', e);
        });
      }
    } catch (e) { console.warn('save expense categories error:', e); }
  }

  async function loadExpenseCategoriesFromDb() {
    if (_categoriesLoadedFromDb) return;
    _categoriesLoadedFromDb = true;
    var local = readLegacyCategories();
    try {
      if (typeof dbGet === 'function') {
        var rec = await dbGet('settings', CATEGORY_SETTINGS_KEY);
        var stored = rec && Array.isArray(rec.value) ? rec.value.filter(Boolean) : null;
        if (stored) {
          local.forEach(function (c) { if (stored.indexOf(c) === -1) stored.push(c); });
          _categoriesCache = stored;
          writeLegacyCategories(stored);
          if (local.length) _saveCustomCategories(stored);
        } else {
          _categoriesCache = local;
          if (local.length) _saveCustomCategories(local);
        }
      } else {
        _categoriesCache = local;
      }
    } catch (e) {
      console.warn('load expense categories error:', e);
      _categoriesCache = local;
    }
  }

  /* ---------------- payment methods ---------------- */

  function configuredMethods() {
    try {
      if (typeof getConfiguredPaymentMethods === 'function') return getConfiguredPaymentMethods() || [];
    } catch (e) { /* ignore */ }
    if (typeof PAYMENT_METHODS !== 'undefined' && Array.isArray(PAYMENT_METHODS)) return PAYMENT_METHODS;
    if (typeof EXPENSE_PAYMENT_METHODS !== 'undefined' && Array.isArray(EXPENSE_PAYMENT_METHODS)) {
      return EXPENSE_PAYMENT_METHODS.map(function (label) { return { id: norm(label), label: label }; });
    }
    return [];
  }

  function paymentById(id) {
    var list = configuredMethods();
    for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
    return null;
  }

  function legacyPaymentId(label) {
    var n = norm(label);
    if (!n) return '';
    if (PAYMENT_ALIASES[n]) return PAYMENT_ALIASES[n];
    var list = configuredMethods();
    for (var i = 0; i < list.length; i++) {
      if (norm(list[i].label) === n || norm(list[i].id) === n) return list[i].id;
    }
    return 'label:' + n;
  }

  function expensePaymentId(exp) {
    if (!exp) return '';
    if (exp.paymentMethodId) return exp.paymentMethodId;
    if (exp.paymentMethod) return legacyPaymentId(exp.paymentMethod);
    return '';
  }

  function paymentDisplay(exp) {
    var id = expensePaymentId(exp);
    var m = id ? paymentById(id) : null;
    if (m && m.label) return String(m.label);
    return exp && exp.paymentMethod ? String(exp.paymentMethod) : t('expensePaymentCash');
  }

  function plainPaymentLabel(id) {
    if (id === 'especes' || !id) return t("payCashShort");
    var m = paymentById(id);
    if (m && m.label) {
      var clean = String(m.label).replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ0-9]+/, '').trim();
      if (clean) return clean;
    }
    return String(id).replace(/^label:/, '') || t("payCashShort");
  }

  function paymentFilterOptions() {
    var map = {};
    configuredMethods().forEach(function (m) {
      if (m && m.id) map[m.id] = String(m.label || m.id);
    });
    (expenses || []).forEach(function (e) {
      var id = expensePaymentId(e);
      if (!id) return;
      if (!map[id]) map[id] = e.paymentMethod || String(id).replace(/^label:/, '');
    });
    return Object.keys(map).sort().map(function (id) { return { id: id, label: map[id] }; });
  }

  /* ---------------- totals ---------------- */

  function computeExpenseTotals(list) {
    var now = new Date();
    var tKey = _expenseDateKey(now);
    var y = now.getFullYear();
    var m = now.getMonth();
    var monthStart = _expenseDateKey(new Date(y, m, 1));
    var lastMonthStart = _expenseDateKey(new Date(y, m - 1, 1));
    var lastMonthEnd = _expenseDateKey(new Date(y, m, 0));
    var mondayOffset = now.getDay() === 0 ? 6 : now.getDay() - 1;
    var monday = new Date(now);
    monday.setDate(now.getDate() - mondayOffset);
    var weekStart = _expenseDateKey(monday);

    var out = {
      total: 0, today: 0, week: 0, month: 0, lastMonth: 0, future: 0,
      totalCount: 0, todayCount: 0, weekCount: 0, monthCount: 0, lastMonthCount: 0, futureCount: 0
    };

    (Array.isArray(list) ? list : []).forEach(function (e) {
      var amt = amountOf(e);
      var d = e && e.date;
      if (!d) return;
      out.total += amt;
      out.totalCount++;
      if (d === tKey) { out.today += amt; out.todayCount++; }
      if (d >= weekStart && d <= tKey) { out.week += amt; out.weekCount++; }
      if (d >= monthStart && d <= tKey) { out.month += amt; out.monthCount++; }
      if (d >= lastMonthStart && d <= lastMonthEnd) { out.lastMonth += amt; out.lastMonthCount++; }
      if (d > tKey) { out.future += amt; out.futureCount++; }
    });

    return out;
  }

  /* ---------------- filtering ---------------- */

  function _getFilteredExpenses() {
    var list = Array.isArray(expenses) ? expenses.slice() : [];
    var search = val('expense-search').trim().toLowerCase();
    var from = val('expense-filter-from');
    var to = val('expense-filter-to');
    var category = val('expense-filter-category');
    var payment = val('expense-filter-payment');
    var sort = val('expense-filter-sort') || 'date-desc';
    var recurringOnly = byId('expense-filter-recurring') ? byId('expense-filter-recurring').checked : false;

    if (from) list = list.filter(function (e) { return (e.date || '') >= from; });
    if (to) list = list.filter(function (e) { return (e.date || '') <= to; });
    if (category) list = list.filter(function (e) { return (e.category || '') === category; });
    if (payment) list = list.filter(function (e) { return expensePaymentId(e) === payment; });
    if (recurringOnly) {
      list = list.filter(function (e) {
        return parseRecurringSchedule(e).type !== 'none' || !!e.recurringOriginId;
      });
    }

    if (search) {
      list = list.filter(function (e) {
        var hay = [
          e.category, e.beneficiary, e.description, e.paymentMethod, e.date,
          String(amountOf(e)), formatPrice(amountOf(e)), paymentDisplay(e)
        ].join(' ').toLowerCase();
        return hay.indexOf(search) !== -1;
      });
    }

    list.sort(function (a, b) {
      var da = a.date || '';
      var db = b.date || '';
      switch (sort) {
        case 'date-asc': return da.localeCompare(db);
        case 'amount-desc': return amountOf(b) - amountOf(a);
        case 'amount-asc': return amountOf(a) - amountOf(b);
        case 'category': return String(a.category || '').localeCompare(String(b.category || ''), 'fr') || db.localeCompare(da);
        default: return db.localeCompare(da);
      }
    });

    return list;
  }

  /* ---------------- summary ---------------- */

  function renderExpenseSummary() {
    var totals = computeExpenseTotals(expenses || []);
    var cur = currency();

    function set(id, value) { var el = byId(id); if (el) el.textContent = value; }

    set('expense-summary-today', '−' + formatPrice(totals.today) + ' ' + cur);
    set('expense-summary-month', '−' + formatPrice(totals.month) + ' ' + cur);
    set('expense-summary-total', '−' + formatPrice(totals.total) + ' ' + cur);

    set('expense-summary-today-count', t('expenseEntriesCount', { count: totals.todayCount }));
    set('expense-summary-total-count', t('expenseEntriesCount', { count: totals.totalCount }));

    var compare = byId('expense-summary-month-compare');
    if (compare) {
      if (totals.lastMonth > 0) {
        var diff = ((totals.month - totals.lastMonth) / totals.lastMonth) * 100;
        var up = diff >= 0;
        compare.textContent = (up ? '▲ ' : '▼ ') + Math.abs(diff).toFixed(1) + '% ' + t('expenseVsLastMonth') +
          ' (' + formatPrice(totals.lastMonth) + ' ' + cur + ')';
        compare.className = 'ex2-kpi-sub ' + (up ? 'is-up' : 'is-down');
      } else {
        compare.textContent = totals.month > 0
          ? t('expenseNoLastMonth')
          : t('expenseEntriesCount', { count: totals.monthCount });
        compare.className = 'ex2-kpi-sub';
      }
    }
  }

  /* ---------------- history ---------------- */

  function paymentGlyph(id) {
    switch (id) {
      case 'especes': return '💵';
      case 'carte': return '💳';
      case 'virement': return '🏦';
      case 'cheque': return '📝';
      case 'credit': return '🕒';
      default: return '•';
    }
  }

  function renderExpensesList() {
    var tbody = byId('expenses-list');
    if (!tbody) return;
    var list = _getFilteredExpenses();
    var cur = currency();
    var tk = todayKey();

    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="ex2-empty-cell">' + escapeHtml(t('noExpenses')) + '</td></tr>';
    } else {
      var canEdit = can('expenses.edit');
      var canDelete = can('expenses.delete');
      var html = '';
      // ponytail: first 200 rows; add virtualization if larger lists are common.
      list.slice(0, 200).forEach(function (e) {
        var planned = e.date && e.date > tk;
        var scheduled = planned ? '<span class="ex2-row-badge ex2-row-badge--planned">' + escapeHtml(t('expensePlanned')) + '</span>' : '';
        var recursion = parseRecurringSchedule(e).type !== 'none';
        var recur = recursion ? '<span class="ex2-row-badge ex2-row-badge--recur" title="' + escapeHtml(t('expenseRecurring')) + '">' + recurringGlyph(e) + ' ' + escapeHtml(t('expenseRecurShort')) + '</span>' : '';
        var actions = '<div class="ex2-row-actions">';
        if (canEdit) {
          actions += '<button type="button" class="ex2-icon-btn" onclick="editExpense(' + jsArg(e.id) + ')" title="' + escapeHtml(t('expenseEditTitle')) + '" aria-label="' + escapeHtml(t('expenseEditTitle')) + '">✏️</button>';
          actions += '<button type="button" class="ex2-icon-btn" onclick="moveExpense(' + jsArg(e.id) + ')" title="' + escapeHtml(t('expenseMoveTitle')) + '" aria-label="' + escapeHtml(t('expenseMoveTitle')) + '">📅</button>';
        }
        if (canDelete) {
          actions += '<button type="button" class="ex2-icon-btn ex2-icon-btn--danger" onclick="deleteExpense(' + jsArg(e.id) + ')" title="' + escapeHtml(t('expenseDeleteTitle')) + '" aria-label="' + escapeHtml(t('expenseDeleteTitle')) + '">🗑</button>';
        }
        actions += '</div>';

        var sub = [];
        if (e.beneficiary) sub.push(escapeHtml(e.beneficiary));
        if (e.description) sub.push(escapeHtml(e.description));
        var subHtml = sub.length
          ? '<span class="ex2-detail-sub">' + sub.join('<span class="ex2-dot">·</span>') + '</span>'
          : '<span class="ex2-detail-sub ex2-muted">—</span>';

        var payId = expensePaymentId(e);
        var payLabel = String(paymentDisplay(e) || '').replace(/^[^0-9A-Za-zÀ-ÖØ-öø-ÿ]+/, '').trim();
        if (!payLabel) payLabel = escapeHtml(String(paymentDisplay(e) || t('expensePaymentCash')));
        else payLabel = escapeHtml(payLabel);
        var payHtml = '<span class="ex2-pay-chip ex2-pay-chip--' + escapeHtml(payId || 'other') + '">' +
          '<span class="ex2-pay-ic">' + paymentGlyph(payId) + '</span>' + payLabel + '</span>';

        html += '<tr class="ex2-row' + (planned ? ' is-planned' : '') + '" data-id="' + escapeHtml(String(e.id)) + '">' +
          '<td class="ex2-cell-date"><span class="ex2-date-main">' + escapeHtml(dateLabel(e.date)) + '</span>' + scheduled + '</td>' +
          '<td class="ex2-cell-detail"><span class="ex2-detail-cat">' + escapeHtml(e.category || '—') + recur + '</span>' + subHtml + '</td>' +
          '<td class="ex2-cell-pay">' + payHtml + '</td>' +
          '<td class="ex2-cell-amount">−' + escapeHtml(formatPrice(amountOf(e))) + ' <span class="ex2-cur">' + escapeHtml(cur) + '</span></td>' +
          '<td class="ex2-cell-actions">' + actions + '</td>' +
          '</tr>';
      });
      tbody.innerHTML = html;
    }

    var total = list.reduce(function (s, e) { return s + amountOf(e); }, 0);
    var countEl = byId('expense-list-count');
    if (countEl) countEl.textContent = t('expenseFilteredCount', { count: list.length });
    var totalEl = byId('expense-list-total');
    if (totalEl) totalEl.textContent = '−' + formatPrice(total) + ' ' + cur;
    if (typeof updateExpenseFilterBadge === 'function') updateExpenseFilterBadge();
  }

  /* ---------------- analytics (chart + categories) ---------------- */

  function expenseChartData(days) {
    var out = [];
    var now = new Date();
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push({ key: _expenseDateKey(d), total: 0 });
    }
    var index = {};
    out.forEach(function (row) { index[row.key] = row; });
    (expenses || []).forEach(function (e) {
      var row = e && index[e.date];
      if (row) row.total += amountOf(e);
    });
    return out;
  }

  function renderExpenseAnalytics() {
    var rangeEl = byId('expense-chart-range');
    _chartDays = parseInt(rangeEl && rangeEl.value, 10) || _chartDays || 14;

    var data = expenseChartData(_chartDays);
    var max = data.reduce(function (m, r) { return Math.max(m, r.total); }, 0);
    var bars = byId('expense-chart-bars');
    var empty = byId('expense-chart-empty');

    if (bars) {
      if (!max) {
        bars.innerHTML = '';
        if (empty) empty.style.display = 'block';
      } else {
        if (empty) empty.style.display = 'none';
        bars.innerHTML = data.map(function (r) {
          var pct = Math.max(2, Math.round((r.total / max) * 100));
          var label = r.key.slice(8);
          var title = dateLabel(r.key) + ' — ' + (r.total ? money(r.total) : t('expenseNone'));
          return '<button type="button" class="ex2-chart-bar" data-date="' + r.key + '" title="' + escapeHtml(title) + '" aria-label="' + escapeHtml(title) + '">' +
            '<span class="ex2-chart-bar-track"><span class="ex2-chart-bar-fill' + (r.total ? '' : ' is-empty') + '" style="height:' + pct + '%"></span></span>' +
            '<span class="ex2-chart-bar-label">' + label + '</span>' +
            '</button>';
        }).join('');
      }
    }

    var box = byId('expense-category-breakdown');
    if (!box) return;
    var totals = typeof computeExpenseCategoryTotals === 'function' ? computeExpenseCategoryTotals(expenses || []) : [];
    var grand = totals.reduce(function (s, r) { return s + r.amount; }, 0);
    totals.sort(function (a, b) { return b.amount - a.amount; });
    if (!totals.length || !grand) {
      box.innerHTML = '<div class="ex2-empty-inline">' + escapeHtml(t('noExpenses')) + '</div>';
      return;
    }
    box.innerHTML = totals.map(function (r) {
      var pct = Math.round((r.amount / grand) * 100);
      return '<button type="button" class="ex2-break-row" data-category="' + escapeHtml(r.category) + '">' +
        '<span class="ex2-break-name">' + escapeHtml(r.category) + '</span>' +
        '<span class="ex2-break-bar"><span style="width:' + Math.max(2, pct) + '%"></span></span>' +
        '<span class="ex2-break-val">−' + escapeHtml(formatPrice(r.amount)) + ' ' + escapeHtml(currency()) + '</span>' +
        '<span class="ex2-break-pct">' + pct + '%</span>' +
        '</button>';
    }).join('');
  }

  /* ---------------- tabs / filter panel ---------------- */

  function setExpenseTab(tab) {
    var target = tab === 'recurring' ? 'recurring' : 'history';
    document.querySelectorAll('[data-exp-tab]').forEach(function (b) {
      var on = b.getAttribute('data-exp-tab') === target;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var hp = byId('exp-panel-history');
    var rp = byId('exp-panel-recurring');
    if (hp) hp.hidden = target !== 'history';
    if (rp) rp.hidden = target !== 'recurring';
    if (target === 'recurring') renderRecurringExpenses();
  }

  function setExpenseFiltersOpen(open) {
    var panel = byId('expense-advanced-filters');
    var btn = byId('btn-expense-toggle-filters');
    if (panel) panel.hidden = !open;
    if (btn) {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.classList.toggle('is-open', !!open);
    }
  }

  function activeExpenseFilterCount() {
    var n = 0;
    if (val('expense-filter-from')) n++;
    if (val('expense-filter-to')) n++;
    if (val('expense-filter-category')) n++;
    if (val('expense-filter-payment')) n++;
    var rec = byId('expense-filter-recurring');
    if (rec && rec.checked) n++;
    return n;
  }

  function updateExpenseFilterBadge() {
    var n = activeExpenseFilterCount();
    var badge = byId('exp-filter-count');
    if (badge) {
      badge.textContent = String(n);
      badge.hidden = n === 0;
    }
    var btn = byId('btn-expense-toggle-filters');
    if (btn) btn.classList.toggle('is-active', n > 0);
  }

  function expenseFilterByDay(date) {
    var from = byId('expense-filter-from');
    var to = byId('expense-filter-to');
    if (from) from.value = date || '';
    if (to) to.value = date || '';
    setExpenseTab('history');
    setExpenseFiltersOpen(true);
    renderExpensesList();
    scrollHistory();
  }

  function expenseFilterByCategory(category) {
    var sel = byId('expense-filter-category');
    if (!sel) return;
    var exists = Array.prototype.some.call(sel.options, function (o) { return o.value === category; });
    if (!exists && category) {
      var opt = document.createElement('option');
      opt.value = category;
      opt.textContent = category;
      sel.appendChild(opt);
    }
    sel.value = category || '';
    setExpenseTab('history');
    setExpenseFiltersOpen(true);
    renderExpensesList();
    scrollHistory();
  }

  function scrollHistory() {
    var history = document.querySelector('.ex2-card--list');
    if (history && typeof history.scrollIntoView === 'function') {
      history.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function resetExpenseFilters() {
    ['expense-search', 'expense-filter-from', 'expense-filter-to'].forEach(function (id) {
      var el = byId(id); if (el) el.value = '';
    });
    ['expense-filter-category', 'expense-filter-payment'].forEach(function (id) {
      var el = byId(id); if (el) el.value = '';
    });
    var sort = byId('expense-filter-sort'); if (sort) sort.value = 'date-desc';
    var rec = byId('expense-filter-recurring'); if (rec) rec.checked = false;
    renderExpensesList();
    setExpenseFiltersOpen(false);
  }

  /* ---------------- recurring manager ---------------- */

  function isExpenseRecurring(exp) {
    return parseRecurringSchedule(exp).type !== 'none' && !(exp && exp.recurringPaused);
  }

  function nextRecurringDate(tpl) {
    if (!tpl || !tpl.date) return '';
    var tk = todayKey();
    if (tpl.date > tk) return tpl.date;
    var sched = parseRecurringSchedule(tpl);
    var today = new Date();
    today.setHours(0, 0, 0, 0);

    if (sched.type === 'daily') {
      var d = new Date(today); d.setDate(d.getDate() + 1);
      return _expenseDateKey(d);
    }
    if (sched.type === 'weekly') {
      var days = sched.days && sched.days.length ? sched.days.slice() : [new Date(tpl.date + 'T00:00:00').getDay() || 7];
      var c = new Date(today); c.setDate(c.getDate() + 1);
      for (var i = 0; i < 14; i++) {
        var wd = c.getDay() === 0 ? 7 : c.getDay();
        if (days.indexOf(wd) !== -1) return _expenseDateKey(c);
        c.setDate(c.getDate() + 1);
      }
      return '';
    }
    if (sched.type === 'monthly') {
      var y = today.getFullYear(), m = today.getMonth();
      for (var n = 0; n < 24; n++) {
        var last = new Date(y, m + 1, 0).getDate();
        var day = Math.min(sched.dayOfMonth, last);
        var key = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        if (key > tk) return key;
        m++; if (m > 11) { m = 0; y++; }
      }
    }
    return '';
  }

  function scheduleLabel(tpl) {
    var sched = parseRecurringSchedule(tpl);
    if (sched.type === 'daily') return t('expenseRecurDaily');
    if (sched.type === 'weekly') {
      var names = ['', t('dayMon'), t('dayTue'), t('dayWed'), t('dayThu'), t('dayFri'), t('daySat'), t('daySun')];
      var days = sched.days && sched.days.length ? sched.days : [];
      if (!days.length && tpl.date) days = [new Date(tpl.date + 'T00:00:00').getDay() || 7];
      return t('expenseRecurWeekly') + ' · ' + days.map(function (d) { return names[d] || d; }).join(', ');
    }
    if (sched.type === 'monthly') return t('expenseRecurMonthly') + ' · ' + t('expenseDayOfMonth', { day: sched.dayOfMonth });
    return '—';
  }

  function renderRecurringExpenses() {
    var box = byId('expense-recurring-list');
    if (!box) return;
    var templates = (expenses || []).filter(function (e) { return parseRecurringSchedule(e).type !== 'none'; });
    templates.sort(function (a, b) { return nextRecurringDate(a).localeCompare(nextRecurringDate(b)); });

    var counter = byId('exp-recur-count');
    if (counter) {
      counter.textContent = String(templates.length);
      counter.hidden = templates.length === 0;
    }

    if (!templates.length) {
      box.innerHTML = '<div class="ex2-empty-inline">' + escapeHtml(t('expenseNoRecurring')) + '</div>';
      return;
    }

    box.innerHTML = templates.map(function (tpl) {
      var paused = !!tpl.recurringPaused;
      var next = paused ? '—' : dateLabel(nextRecurringDate(tpl));
      return '<div class="ex2-recur-item' + (paused ? ' is-paused' : '') + '">' +
        '<span class="ex2-recur-ic">' + recurringGlyph(tpl) + '</span>' +
        '<div class="ex2-recur-main">' +
        '<span class="ex2-recur-cat">' + escapeHtml(tpl.category || '—') +
        (paused ? ' <span class="ex2-row-badge">' + escapeHtml(t('expenseRecurringPaused')) + '</span>' : '') + '</span>' +
        '<span class="ex2-recur-meta">' + escapeHtml(scheduleLabel(tpl)) + ' · −' + escapeHtml(formatPrice(amountOf(tpl))) + ' ' + escapeHtml(currency()) + '</span>' +
        '</div>' +
        '<div class="ex2-recur-next"><span>' + escapeHtml(paused ? t('expenseRecurringPaused') : t('expenseNextDate')) + '</span><strong>' + escapeHtml(next) + '</strong></div>' +
        '<div class="ex2-recur-actions">' +
        '<button type="button" class="ex2-icon-btn" data-recur-action="edit" data-id="' + escapeHtml(String(tpl.id)) + '" title="' + escapeHtml(t('expenseEditTitle')) + '" aria-label="' + escapeHtml(t('expenseEditTitle')) + '">✏️</button>' +
        '<button type="button" class="ex2-icon-btn" data-recur-action="' + (paused ? 'resume' : 'pause') + '" data-id="' + escapeHtml(String(tpl.id)) + '" title="' + escapeHtml(paused ? t('expenseResumeRecurring') : t('expensePauseRecurring')) + '" aria-label="' + escapeHtml(paused ? t('expenseResumeRecurring') : t('expensePauseRecurring')) + '">' + (paused ? '▶' : '⏸') + '</button>' +
        '</div>' +
        '</div>';
    }).join('');
  }

  async function toggleExpenseRecurringPause(id, paused) {
    if (!guard('expenses.edit')) return;
    try {
      var tpl = await dbGet('expenses', id);
      if (!tpl) { showToast(t('expenseNotFound'), 'error'); return; }
      tpl.recurringPaused = !!paused;
      await dbPut('expenses', tpl);
      if (typeof logAudit === 'function') await logAudit('EXPENSE_RECURRING_PAUSED', t("expense.018a9250") + id + (paused ? (" " + t("expense.eef63ac7")) : ' reprise'));
      showToast(paused ? t('expenseRecurringPausedToast') : t('expenseRecurringResumedToast'), 'success');
      await loadExpenses();
    } catch (e) {
      console.error('toggle recurring pause error:', e);
      showToast(t('saveFailedExcl'), 'error');
    }
  }

  function editRecurringSeries(id) {
    editExpense(id);
    var form = byId('expense-form');
    if (form && typeof form.scrollIntoView === 'function') form.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* ---------------- category manager ---------------- */

  function renderCategoryManager() {
    var box = byId('expense-category-list');
    if (!box) return;
    var custom = _getCustomCategories();
    if (!custom.length) {
      box.innerHTML = '<div class="ex2-empty-inline">' + escapeHtml(t('expenseNoCustomCategories')) + '</div>';
      return;
    }
    box.innerHTML = custom.map(function (c) {
      return '<div class="ex2-cat-chip"><span>' + escapeHtml(c) + '</span>' +
        '<button type="button" onclick="removeExpenseCategory(' + jsArg(c) + ')" title="' + escapeHtml(t('expenseCategoryRemove')) + '" aria-label="' + escapeHtml(t('expenseCategoryRemove')) + '">✕</button></div>';
    }).join('');
  }

  function addExpenseCategory() {
    if (!guard('expenses.edit')) return;
    var input = byId('input-expense-new-category');
    if (!input) return;
    var name = String(input.value || '').trim();
    if (!name) { showToast(t('expenseCategoryNameRequired'), 'warning'); return; }
    if (_getAllCategories().indexOf(name) !== -1) {
      showToast(t('expenseCategoryExists'), 'warning');
      input.value = '';
      input.focus();
      return;
    }
    var list = _getCustomCategories();
    list.push(name);
    _saveCustomCategories(list);
    input.value = '';
    populateExpenseCategoryOptions();
    renderCategoryManager();
    showToast(t('expenseCategoryAdded'), 'success');
  }

  function removeExpenseCategory(name) {
    if (!guard('expenses.edit')) return;
    var list = _getCustomCategories();
    var i = list.indexOf(name);
    if (i === -1) return;
    list.splice(i, 1);
    _saveCustomCategories(list);
    populateExpenseCategoryOptions();
    renderCategoryManager();
    showToast(t('expenseCategoryRemoved'), 'info');
  }

  function openExpenseCategoriesModal() {
    var modal = byId('expense-categories-modal');
    if (!modal) return;
    renderCategoryManager();
    modal.hidden = false;
    var input = byId('input-expense-new-category');
    if (input) setTimeout(function () { try { input.focus(); } catch (e) {} }, 50);
  }

  function closeExpenseCategoriesModal() {
    var modal = byId('expense-categories-modal');
    if (modal) modal.hidden = true;
  }

  /* ---------------- form options / bindings ---------------- */

  function populateExpenseCategoryOptions() {
    var select = byId('expense-category');
    if (select) {
      var current = select.value;
      var options = _getAllCategories().filter(function (c) { return c !== t('variantTypeOther'); });
      var html = options.map(function (c) {
        return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>';
      }).join('');
      html += '<option value="__autre__">' + escapeHtml(t('expenseOtherCategory')) + '</option>';
      select.innerHTML = html;
      if (current && current !== t('variantTypeOther') && _getAllCategories().indexOf(current) !== -1) select.value = current;
      else select.value = options[0] || '__autre__';
    }

    var filter = byId('expense-filter-category');
    if (filter) {
      var keep = filter.value;
      var seen = {};
      var cats = [];
      _getAllCategories().forEach(function (c) { if (!seen[c]) { seen[c] = 1; cats.push(c); } });
      (expenses || []).forEach(function (e) {
        if (e && e.category && !seen[e.category]) { seen[e.category] = 1; cats.push(e.category); }
      });
      cats.sort(function (a, b) { return String(a).localeCompare(String(b), 'fr'); });
      var fhtml = '<option value="">' + escapeHtml(t('expenseAllCategories')) + '</option>' +
        cats.map(function (c) { return '<option value="' + escapeHtml(c) + '">' + escapeHtml(c) + '</option>'; }).join('');
      filter.innerHTML = fhtml;
      if (keep && seen[keep]) filter.value = keep;
    }

    var paySelect = byId('expense-payment');
    if (paySelect) {
      var keepPay = paySelect.value;
      var methods = configuredMethods();
      if (!methods.length) methods = [{ id: 'especes', label: t("payCashShort") }];
      paySelect.innerHTML = methods.map(function (m) {
        return '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.label || m.id) + '</option>';
      }).join('');
      if (keepPay && methods.some(function (m) { return m.id === keepPay; })) paySelect.value = keepPay;
      else {
        var def = (typeof settings !== 'undefined' && settings && settings.defaultPayment) ? settings.defaultPayment : '';
        var defId = def ? (paymentById(def) ? def : legacyPaymentId(def)) : '';
        paySelect.value = defId && methods.some(function (m) { return m.id === defId; }) ? defId : methods[0].id;
      }
    }

    var payFilter = byId('expense-filter-payment');
    if (payFilter) {
      var keepPf = payFilter.value;
      var opts = paymentFilterOptions();
      payFilter.innerHTML = '<option value="">' + escapeHtml(t('expenseAllPayments')) + '</option>' +
        opts.map(function (o) { return '<option value="' + escapeHtml(o.id) + '">' + escapeHtml(o.label) + '</option>'; }).join('');
      if (keepPf && opts.some(function (o) { return o.id === keepPf; })) payFilter.value = keepPf;
    }

    var cur = byId('expense-amount-currency');
    if (cur) cur.textContent = currency();
  }

  function resetFormState(skipNativeReset) {
    _expensesEditingId = null;
    var form = byId('expense-form');
    if (form && !skipNativeReset) form.reset();
    var date = byId('expense-date');
    if (date) date.value = _expenseDateKey();
    var otherRow = byId('expense-category-other-row');
    if (otherRow) otherRow.style.display = 'none';
    var other = byId('expense-category-other');
    if (other) other.value = '';
    var rec = byId('expense-recurrence');
    if (rec) rec.value = 'none';
    var chips = document.querySelectorAll('#expense-recur-days .expense-day-chip');
    chips.forEach(function (c) { c.classList.remove('active'); });
    var adv = byId('expense-advanced');
    if (adv) adv.open = false;
    var title = byId('expense-form-title');
    if (title) title.textContent = t('expenseAddTitle');
    var btn = byId('btn-save-expense');
    if (btn) btn.textContent = t('expenseSaveBtn');
    populateExpenseCategoryOptions();
    syncRecurrenceUI();
    var amount = byId('expense-amount');
    if (amount) amount.value = '';
  }

  function setupExpenseForm() {
    var form = byId('expense-form');
    if (form && !form.dataset.bound) {
      form.dataset.bound = '1';
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        await saveExpense();
      });
      form.addEventListener('reset', function () {
        setTimeout(function () { resetFormState(true); }, 0);
      });
    }

    var date = byId('expense-date');
    if (date && !date.value) date.value = _expenseDateKey();

    var cat = byId('expense-category');
    if (cat && !cat.dataset.bound) {
      cat.dataset.bound = '1';
      cat.addEventListener('change', function () {
        var row = byId('expense-category-other-row');
        if (row) row.style.display = this.value === '__autre__' ? '' : 'none';
      });
    }

    var rec = byId('expense-recurrence');
    if (rec && !rec.dataset.bound) {
      rec.dataset.bound = '1';
      rec.addEventListener('change', function () {
        if (this.value !== 'none') {
          var adv = byId('expense-advanced');
          if (adv) adv.open = true;
        }
        syncRecurrenceUI();
      });
    }

    document.querySelectorAll('#expense-recur-days .expense-day-chip').forEach(function (chip) {
      if (chip.dataset.bound) return;
      chip.dataset.bound = '1';
      chip.addEventListener('click', function () { this.classList.toggle('active'); });
    });

    if (date && !date.dataset.boundRecur) {
      date.dataset.boundRecur = '1';
      date.addEventListener('change', function () {
        var d = new Date(this.value + 'T12:00:00');
        var day = byId('expense-recur-day');
        if (!isNaN(d.getTime()) && day && !_expensesEditingId) day.value = d.getDate();
      });
    }

    syncRecurrenceUI();

    ['expense-filter-from', 'expense-filter-to', 'expense-filter-category', 'expense-filter-payment', 'expense-filter-sort'].forEach(function (id) {
      var el = byId(id);
      if (!el || el.dataset.bound) return;
      el.dataset.bound = '1';
      el.addEventListener('change', renderExpensesList);
    });

    var search = byId('expense-search');
    if (search && !search.dataset.bound) {
      search.dataset.bound = '1';
      search.addEventListener('input', renderExpensesList);
    }

    var recOnly = byId('expense-filter-recurring');
    if (recOnly && !recOnly.dataset.bound) {
      recOnly.dataset.bound = '1';
      recOnly.addEventListener('change', renderExpensesList);
    }

    var reset = byId('btn-expense-reset-filters');
    if (reset && !reset.dataset.bound) {
      reset.dataset.bound = '1';
      reset.addEventListener('click', resetExpenseFilters);
    }

    document.querySelectorAll('[data-exp-tab]').forEach(function (tabBtn) {
      if (tabBtn.dataset.bound) return;
      tabBtn.dataset.bound = '1';
      tabBtn.addEventListener('click', function () {
        setExpenseTab(tabBtn.getAttribute('data-exp-tab'));
      });
    });

    var filterToggle = byId('btn-expense-toggle-filters');
    if (filterToggle && !filterToggle.dataset.bound) {
      filterToggle.dataset.bound = '1';
      filterToggle.addEventListener('click', function () {
        var panel = byId('expense-advanced-filters');
        setExpenseFiltersOpen(!!(panel && panel.hidden));
      });
    }

    updateExpenseFilterBadge();

    var range = byId('expense-chart-range');
    if (range && !range.dataset.bound) {
      range.dataset.bound = '1';
      range.addEventListener('change', renderExpenseAnalytics);
    }

    var bars = byId('expense-chart-bars');
    if (bars && !bars.dataset.bound) {
      bars.dataset.bound = '1';
      bars.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-date]');
        if (b && b.dataset.date) expenseFilterByDay(b.dataset.date);
      });
    }

    var breakdown = byId('expense-category-breakdown');
    if (breakdown && !breakdown.dataset.bound) {
      breakdown.dataset.bound = '1';
      breakdown.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-category]');
        if (b) expenseFilterByCategory(b.dataset.category);
      });
    }

    var recurList = byId('expense-recurring-list');
    if (recurList && !recurList.dataset.bound) {
      recurList.dataset.bound = '1';
      recurList.addEventListener('click', function (ev) {
        var b = ev.target.closest('[data-recur-action]');
        if (!b) return;
        var id = b.dataset.id;
        var action = b.dataset.recurAction;
        if (action === 'edit') editRecurringSeries(id);
        else toggleExpenseRecurringPause(id, action === 'pause');
      });
    }

    var exportBtn = byId('btn-export-expenses');
    if (exportBtn && !exportBtn.dataset.bound) {
      exportBtn.dataset.bound = '1';
      exportBtn.addEventListener('click', exportExpensesCSV);
    }

    var manage = byId('btn-manage-expense-categories');
    if (manage && !manage.dataset.bound) {
      manage.dataset.bound = '1';
      manage.addEventListener('click', openExpenseCategoriesModal);
    }

    var close = byId('expense-categories-close');
    if (close && !close.dataset.bound) {
      close.dataset.bound = '1';
      close.addEventListener('click', closeExpenseCategoriesModal);
    }

    var modal = byId('expense-categories-modal');
    if (modal && !modal.dataset.bound) {
      modal.dataset.bound = '1';
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) closeExpenseCategoriesModal();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !modal.hidden) closeExpenseCategoriesModal();
      });
    }

    var addCat = byId('btn-add-expense-category');
    if (addCat && !addCat.dataset.bound) {
      addCat.dataset.bound = '1';
      addCat.addEventListener('click', addExpenseCategory);
    }

    var newCat = byId('input-expense-new-category');
    if (newCat && !newCat.dataset.bound) {
      newCat.dataset.bound = '1';
      newCat.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); addExpenseCategory(); }
      });
    }
  }

  /* ---------------- CRUD ---------------- */

  async function loadExpenses() {
    try {
      await loadExpenseCategoriesFromDb();
      setupExpenseForm();
      expenses = await dbGetAll('expenses');
      expenses.sort(function (a, b) { return (b.date || '').localeCompare(a.date || ''); });
      populateExpenseCategoryOptions();
      renderExpenseSummary();
      renderExpensesList();
      renderExpenseAnalytics();
      renderRecurringExpenses();
    } catch (e) {
      console.error('Load expenses error:', e);
    }
  }

  function renderExpensesDay() { /* day panel removed — history date filter replaces it */ }

  async function saveExpense() {
    var editing = !!_expensesEditingId;
    if (!guard(editing ? 'expenses.edit' : 'expenses.create')) return;

    var date = (byId('expense-date') ? byId('expense-date').value : '').trim();
    var amount = parseFloat(byId('expense-amount') ? byId('expense-amount').value : '');
    if (!date) { showToast(t('expenseDateRequired'), 'warning'); return; }
    if (!amount || isNaN(amount) || amount <= 0) { showToast(t('expenseAmountRequired'), 'warning'); return; }

    var category = byId('expense-category') ? byId('expense-category').value : '';
    if (category === '__autre__') {
      category = byId('expense-category-other') ? byId('expense-category-other').value.trim() : '';
    }
    if (!category) { showToast(t('expenseCategoryRequired'), 'warning'); return; }

    var paymentId = byId('expense-payment') ? byId('expense-payment').value : 'especes';
    var recurrence = byId('expense-recurrence') ? byId('expense-recurrence').value : 'none';
    var days = Array.prototype.map.call(document.querySelectorAll('#expense-recur-days .expense-day-chip.active'), function (c) {
      return parseInt(c.dataset.day, 10);
    });
    var recurDayEl = byId('expense-recur-day');
    var recurDay = recurDayEl ? parseInt(recurDayEl.value, 10) : 1;
    var schedule = scheduleString(recurrence, days, recurDay);

    var record = {
      date: date,
      category: category,
      amount: typeof round2 === 'function' ? round2(amount) : amount,
      beneficiary: byId('expense-beneficiary') ? byId('expense-beneficiary').value.trim() : '',
      description: byId('expense-description') ? byId('expense-description').value.trim() : '',
      paymentMethodId: paymentId,
      paymentMethod: plainPaymentLabel(paymentId),
      recurring: schedule,
      createdAt: new Date().toISOString(),
      createdBy: typeof currentUser !== 'undefined' && currentUser ? currentUser.name : null
    };

    try {
      if (editing) {
        var existing = await dbGet('expenses', _expensesEditingId);
        record.id = _expensesEditingId;
        if (existing) {
          if (existing.recurId) record.recurId = existing.recurId;
          if (existing.recurringOriginId) record.recurringOriginId = existing.recurringOriginId;
          if (existing.recurringPaused) record.recurringPaused = true;
        }
        await dbPut('expenses', record);
        showToast(t('expenseUpdated'), 'success');
      } else {
        var newId = await dbPut('expenses', record);
        if (schedule) {
          var ym = _ymOf(date) || _expenseDateKey().slice(0, 7);
          record.id = newId;
          record.recurringOriginId = newId;
          record.recurId = newId + ':' + ym;
          await dbPut('expenses', record);
        }
        if (paymentId === 'especes' && typeof window.logCashMovement === 'function') {
          try { await window.logCashMovement('expense', record.amount, category || t('expenseAddTitle'), newId); }
          catch (e) { console.error('[expenses] cash movement:', e); }
        }
        showToast(t('expenseAdded'), 'success');
      }

      if (typeof logAudit === 'function') {
        await logAudit(editing ? 'EXPENSE_UPDATED' : 'EXPENSE_CREATED',
          (editing ? t("expense.5b6363c7") + record.id : t("expenseAddTitle")) + ' — ' + category + ' : ' + formatPrice(amount) + ' ' + currency());
      }

      resetFormState();
      if (typeof playSuccess === 'function') playSuccess();
      await loadExpenses();
      if (typeof window.createAutoBackup === 'function') await window.createAutoBackup();
    } catch (e) {
      console.error('Save expense error:', e);
      showToast(t('saveFailedExcl'), 'error');
    }
  }

  async function editExpense(id) {
    if (!guard('expenses.edit')) return;
    var exp = await dbGet('expenses', id);
    if (!exp) { showToast(t('expenseNotFound'), 'error'); return; }

    var date = byId('expense-date'); if (date) date.value = exp.date || '';
    var amount = byId('expense-amount'); if (amount) amount.value = exp.amount || '';
    var ben = byId('expense-beneficiary'); if (ben) ben.value = exp.beneficiary || '';
    var desc = byId('expense-description'); if (desc) desc.value = exp.description || '';

    var pay = byId('expense-payment');
    if (pay) {
      var pid = expensePaymentId(exp);
      var exists = Array.prototype.some.call(pay.options, function (o) { return o.value === pid; });
      if (!exists && pid) {
        var opt = document.createElement('option');
        opt.value = pid; opt.textContent = exp.paymentMethod || pid;
        pay.appendChild(opt);
      }
      if (pid) pay.value = pid;
    }

    var sched = parseRecurringSchedule(exp);
    var rec = byId('expense-recurrence'); if (rec) rec.value = sched.type;
    document.querySelectorAll('#expense-recur-days .expense-day-chip').forEach(function (chip) {
      var d = parseInt(chip.dataset.day, 10);
      chip.classList.toggle('active', sched.type === 'weekly' && sched.days.indexOf(d) !== -1);
    });
    var recurDay = byId('expense-recur-day'); if (recurDay) recurDay.value = sched.dayOfMonth;
    syncRecurrenceUI();

    var cat = byId('expense-category');
    var otherRow = byId('expense-category-other-row');
    var other = byId('expense-category-other');
    if (cat && otherRow && other) {
      if (exp.category === t('variantTypeOther')) {
        cat.value = '__autre__'; otherRow.style.display = ''; other.value = '';
      } else if (_getAllCategories().indexOf(exp.category) !== -1) {
        cat.value = exp.category; otherRow.style.display = 'none';
      } else {
        cat.value = '__autre__'; otherRow.style.display = ''; other.value = exp.category || '';
      }
    }

    var adv = byId('expense-advanced');
    if (adv) adv.open = sched.type !== 'none';
    var title = byId('expense-form-title');
    if (title) title.textContent = t('expenseEditTitle');
    var btn = byId('btn-save-expense');
    if (btn) btn.textContent = t('expenseEditBtn');

    _expensesEditingId = id;
    if (amount) { amount.focus(); amount.select(); }
  }

  async function deleteExpense(id) {
    if (!guard('expenses.delete')) return;
    if (typeof showConfirm === 'function' && !(await showConfirm(t('expenseConfirmDelete')))) return;
    try {
      var exp = await dbGet('expenses', id);
      await dbDelete('expenses', id);
      if (exp && expensePaymentId(exp) === 'especes' && typeof window.logCashMovement === 'function') {
        try { await window.logCashMovement('in', exp.amount, t('expenseDeleted'), id); }
        catch (e) { console.error('[expenses] cash movement:', e); }
      }
      showToast(t('expenseDeleted'), 'success');
      if (typeof logAudit === 'function') await logAudit('EXPENSE_DELETED', t("expense.660ca751") + id + (" " + t("analytics.824a7797")));
      await loadExpenses();
      if (typeof window.createAutoBackup === 'function') await window.createAutoBackup();
    } catch (e) {
      console.error('Delete expense error:', e);
      showToast(t('deleteFailed'), 'error');
    }
  }

  function exportExpensesCSV() {
    if (!guard('expenses.view')) return;
    var list = _getFilteredExpenses();
    if (!list.length) { showToast(t('expenseNoExpensesToExport'), 'warning'); return; }

    var cur = currency();
    var header = ['date', 'categorie', 'montant', 'devise', 'beneficiaire', 'description', 'paiement', 'recurrence'];
    var rows = list.map(function (e) {
      return [
        e.date || '',
        e.category || '',
        (parseFloat(e.amount) || 0).toFixed(2),
        cur,
        e.beneficiary || '',
        e.description || '',
        expensePaymentId(e) || e.paymentMethod || 'especes',
        parseRecurringSchedule(e).type !== 'none' ? String(e.recurring || '') : ''
      ];
    });
    var csv = '\ufeff' + [header].concat(rows).map(function (row) {
      return row.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(';');
    }).join('\n');

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'depenses_' + _expenseDateKey() + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(t('expenseExported') + ' (' + list.length + ')', 'success');
  }

  /* ---------------- exports ---------------- */

  window.loadExpenses = loadExpenses;
  window.loadExpenseCategoriesFromDb = loadExpenseCategoriesFromDb;
  window.setupExpenseForm = setupExpenseForm;
  window.saveExpense = saveExpense;
  window.editExpense = editExpense;
  window.deleteExpense = deleteExpense;
  window.renderExpensesList = renderExpensesList;
  window.renderExpenseSummary = renderExpenseSummary;
  window.renderExpenseAnalytics = renderExpenseAnalytics;
  window.renderRecurringExpenses = renderRecurringExpenses;
  window.renderExpensesDay = renderExpensesDay;
  window.populateExpenseCategoryOptions = populateExpenseCategoryOptions;
  window.computeExpenseTotals = computeExpenseTotals;
  window.isExpenseRecurring = isExpenseRecurring;
  window.nextRecurringDate = nextRecurringDate;
  window._getFilteredExpenses = _getFilteredExpenses;
  window._getCustomCategories = _getCustomCategories;
  window._getAllCategories = _getAllCategories;
  window._saveCustomCategories = _saveCustomCategories;
  window.addExpenseCategory = addExpenseCategory;
  window.removeExpenseCategory = removeExpenseCategory;
  window.renderCategoryManager = renderCategoryManager;
  window.openExpenseCategoriesModal = openExpenseCategoriesModal;
  window.closeExpenseCategoriesModal = closeExpenseCategoriesModal;
  window.toggleExpenseRecurringPause = toggleExpenseRecurringPause;
  window.editRecurringSeries = editRecurringSeries;
  window.exportExpensesCSV = exportExpensesCSV;
  window.expenseFilterByDay = expenseFilterByDay;
  window.expenseFilterByCategory = expenseFilterByCategory;
  window.resetExpenseFilters = resetExpenseFilters;
  window.setExpenseTab = setExpenseTab;
  window.setExpenseFiltersOpen = setExpenseFiltersOpen;
  window.updateExpenseFilterBadge = updateExpenseFilterBadge;
  window.expensePaymentId = expensePaymentId;
  window.expensePaymentLabel = paymentDisplay;
  window.plainPaymentLabel = plainPaymentLabel;

  console.log('💸 Expenses UI overlay loaded');
})();

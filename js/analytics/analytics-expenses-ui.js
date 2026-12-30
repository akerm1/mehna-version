/* ============================================================
   Analytics — expenses panel redesign overlay
   Loaded after js/analytics/analytics-ui.js.

   Redefines window.renderAnalyticsExpenses so the analytics
   expenses block uses the configured currency, the shared
   category totals helper, and no duplicated "recent expenses"
   list (full history lives in the Expenses view).
   ============================================================ */
(function () {
  'use strict';

  function byId(id) { return document.getElementById(id); }

  function currency() { return typeof getCurrency === 'function' ? getCurrency() : 'DA'; }

  function money(n) { return formatPrice(Number(n) || 0) + ' ' + currency(); }

  function escape(txt) { return typeof escapeHtml === 'function' ? escapeHtml(txt) : String(txt == null ? '' : txt); }

  function labeled(key, fallback) {
    var out = typeof t === 'function' ? t(key) : key;
    return out === key ? fallback : out;
  }

  function categoryTotals(list) {
    if (typeof computeExpenseCategoryTotals === 'function') {
      try { return computeExpenseCategoryTotals(list) || []; } catch (e) { /* fall through */ }
    }
    var map = {};
    (list || []).forEach(function (e) {
      var cat = (e && e.category) || t("variantTypeOther");
      map[cat] = (map[cat] || 0) + (parseFloat(e && e.amount) || 0);
    });
    return Object.keys(map).map(function (cat) { return { category: cat, amount: map[cat] }; });
  }

  function monthKey(offset) {
    var now = new Date();
    var d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function dailySeries(list, days) {
    var out = [];
    var now = new Date();
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      out.push({
        key: d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'),
        total: 0
      });
    }
    var index = {};
    out.forEach(function (row) { index[row.key] = row; });
    (list || []).forEach(function (e) {
      var row = e && index[String(e.date || '').slice(0, 10)];
      if (row) row.total += parseFloat(e.amount) || 0;
    });
    return out;
  }

  function renderAnalyticsExpenses(list) {
    var box = byId('analytics-expenses-container');
    if (!box) return;

    var rows = Array.isArray(list) ? list.slice() : [];
    window._lastAnalyticsExpenses = rows;

    if (!rows.length) {
      box.innerHTML = '<div class="db-empty"><div class="db-empty-icon">💸</div><p>' +
        escape(labeled('noExpenses', t("noExpenses"))) + '</p></div>';
      return;
    }

    var cur = currency();
    var thisMonth = monthKey(0);
    var lastMonth = monthKey(-1);
    var monthTotal = 0;
    var monthCount = 0;
    var lastMonthTotal = 0;
    var grandTotal = 0;

    rows.forEach(function (e) {
      var amt = parseFloat(e.amount) || 0;
      var mk = String(e.date || '').slice(0, 7);
      grandTotal += amt;
      if (mk === thisMonth) { monthTotal += amt; monthCount++; }
      else if (mk === lastMonth) { lastMonthTotal += amt; }
    });

    var delta = '';
    if (lastMonthTotal > 0) {
      var pct = ((monthTotal - lastMonthTotal) / lastMonthTotal) * 100;
      delta = '<span style="font-size:11px;font-weight:700;color:' + (pct >= 0 ? 'var(--danger)' : '#1f9d55') + ';">' +
        (pct >= 0 ? '▲ ' : '▼ ') + Math.abs(pct).toFixed(1) + '% ' +
        escape(labeled('expenseVsLastMonth', t("analytics.81e68cb4"))) + '</span>';
    }

    var kpis = '<div style="display:flex;gap:16px;flex-wrap:wrap;">' +
      '<div style="flex:1;min-width:140px;background:#fff;border:1px solid #f0e8e8;border-radius:10px;padding:14px;">' +
      '<div style="font-size:12px;color:#999;">' + escape(labeled('expenseThisMonth', t("thisMonthLabel"))) + '</div>' +
      '<div style="font-size:20px;font-weight:800;color:var(--danger);">−' + escape(money(monthTotal)) + '</div>' +
      '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:2px;">' +
      '<span style="font-size:11px;color:#999;">' + escape(labeled('expenseEntriesCount', t("analytics.9254f62e")).replace('{{count}}', String(monthCount))) + '</span>' +
      delta + '</div>' +
      '</div>' +
      '<div style="flex:1;min-width:140px;background:#fff;border:1px solid #f0e8e8;border-radius:10px;padding:14px;">' +
      '<div style="font-size:12px;color:#999;">' + escape(labeled('expenseLastMonth', t("expenseLastMonth"))) + '</div>' +
      '<div style="font-size:20px;font-weight:800;color:#999;">−' + escape(money(lastMonthTotal)) + '</div>' +
      '</div>' +
      '<div style="flex:1;min-width:140px;background:#fff;border:1px solid #f0e8e8;border-radius:10px;padding:14px;">' +
      '<div style="font-size:12px;color:#999;">' + escape(labeled('expenseTotal', t("expenseTotal"))) + '</div>' +
      '<div style="font-size:20px;font-weight:800;color:var(--danger);">−' + escape(money(grandTotal)) + '</div>' +
      '</div>' +
      '</div>';

    var series = dailySeries(rows, 14);
    var max = series.reduce(function (m, r) { return Math.max(m, r.total); }, 0) || 1;
    var trend = '<div style="margin:14px 0 4px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px;">' +
      '<span style="font-weight:700;color:#555;font-size:13px;">' + escape(labeled('expenseDailyTrend', t("expenseDailyTrend"))) + '</span>' +
      '</div>' +
      '<div style="display:flex;align-items:flex-end;gap:3px;height:96px;padding:0 4px;background:#fff;border:1px solid #f0e8e8;border-radius:10px;">' +
      series.map(function (r) {
        var h = Math.max(2, Math.round((r.total / max) * 76));
        var label = r.key.slice(5);
        var title = label + ' : ' + money(r.total);
        return '<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:2px;min-width:0;height:100%;padding-bottom:4px;">' +
          '<div style="width:70%;background:' + (r.total > 0 ? 'var(--danger)' : '#eee') + ';height:' + h + 'px;border-radius:3px 3px 0 0;" title="' + escape(title) + '"></div>' +
          '<div style="font-size:8px;color:#bbb;white-space:nowrap;overflow:hidden;">' + escape(r.key.slice(8)) + '</div>' +
          '</div>';
      }).join('') +
      '</div></div>';

    var totals = categoryTotals(rows).filter(function (r) { return r && r.amount > 0; });
    totals.sort(function (a, b) { return b.amount - a.amount; });
    var sum = totals.reduce(function (s, r) { return s + r.amount; }, 0) || 1;

    var catRows = totals.map(function (r) {
      var pct = Math.max(1, Math.min(100, (r.amount / sum) * 100));
      return '<div class="db-row" style="display:flex;justify-content:space-between;padding:7px 12px;border-bottom:1px solid #f5f0f0;">' +
        '<div style="flex:1;min-width:0;">' +
        '<div style="display:flex;justify-content:space-between;gap:10px;">' +
        '<span style="font-size:13px;color:#555;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + escape(r.category) + '</span>' +
        '<span style="font-weight:600;color:var(--danger);font-size:13px;white-space:nowrap;">−' + escape(money(r.amount)) + '</span>' +
        '</div>' +
        '<div style="height:5px;background:#f5f0f0;border-radius:3px;margin-top:3px;"><div style="height:5px;background:var(--danger);border-radius:3px;width:' + Math.round(pct) + '%;"></div></div>' +
        '</div></div>';
    }).join('');

    var viewAll = labeled('analyticsExpensesViewAll', t("analytics.ff73ebbe"));
    var catTitle = labeled('expenseByCategory', t("metricCategories"));

    box.innerHTML = '<div class="ad-expenses-grid" style="display:flex;gap:20px;flex-wrap:wrap;">' +
      '<div style="flex:1.4;min-width:280px;">' + kpis + trend + '</div>' +
      '<div style="flex:1;min-width:240px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:8px;">' +
      '<span style="font-weight:700;color:#555;font-size:13px;">' + escape(catTitle) + '</span>' +
      '<button type="button" class="exp-link-btn" onclick="switchView(\'expenses\')" style="border:none;background:transparent;color:#4361ee;font-size:12px;font-weight:700;cursor:pointer;padding:2px 4px;">' +
      escape(viewAll) + ' →</button>' +
      '</div>' +
      '<div style="border:1px solid #f0e0e0;border-radius:8px;overflow:hidden;">' + catRows +
      '<div style="display:flex;justify-content:space-between;padding:8px 12px;background:#ffebee;font-weight:700;">' +
      '<span style="color:var(--danger);">' + escape(labeled('expenseTotalLabel', t("expenseTotalLabel"))) + '</span>' +
      '<span style="color:var(--danger);">−' + escape(money(grandTotal)) + '</span>' +
      '</div></div>' +
      '</div>' +
      '</div>';
  }

  window.renderAnalyticsExpenses = renderAnalyticsExpenses;
  console.log('📊 Analytics expenses panel overlay loaded');
})();

// Reports and analytics. Pick a period and every chart and table below is rebuilt from the stored records.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  const state = { period: 'month', from: '', to: '' };

  function currentRange() {
    const today = u.todayISO(); const nowKey = u.monthKey(today);
    switch (state.period) {
      case 'week': { const s = u.startOfWeek(today); return { from: s, to: u.addDays(s, 6), label: 'This week' }; }
      case 'last': { const b = u.monthBounds(u.shiftMonth(nowKey, -1)); return { from: b.start, to: b.end, label: u.monthLabel(u.shiftMonth(nowKey, -1)) }; }
      case 'three': return { from: u.monthBounds(u.shiftMonth(nowKey, -2)).start, to: today, label: 'Last 3 months' };
      case 'custom': return { from: state.from, to: state.to, label: 'Custom range' };
      default: { const b = u.monthBounds(nowKey); return { from: b.start, to: b.end, label: u.monthLabel(nowKey) }; }
    }
  }

  // Split a range into day, week or month buckets depending on how long it is.
  function buckets(from, to) {
    const span = u.diffDays(from, to) + 1; const out = [];
    if (span <= 14) {
      for (let d = from; d <= to; d = u.addDays(d, 1)) out.push({ from: d, to: d, label: span <= 7 ? u.parseISO(d).toLocaleDateString('en-PH', { weekday: 'short' }) : u.formatDate(d, 'day') });
    } else if (span <= 70) {
      for (let s = u.startOfWeek(from); s <= to; s = u.addDays(s, 7)) out.push({ from: s < from ? from : s, to: u.addDays(s, 6) > to ? to : u.addDays(s, 6), label: u.formatDate(s, 'day') });
    } else {
      for (let k = u.monthKey(from); k <= u.monthKey(to); k = u.shiftMonth(k, 1)) { const b = u.monthBounds(k); out.push({ from: b.start < from ? from : b.start, to: b.end > to ? to : b.end, label: u.parseISO(k + '-01').toLocaleDateString('en-PH', { month: 'short' }) }); }
    }
    return out;
  }

  function exportCsv(range, expenses, allowances, savings) {
    const rows = [['PennyWise report'], ['Period', range.label, range.from, range.to], [], ['Date', 'Type', 'Description', 'Category', 'Amount', 'Payment method', 'Need or want', 'Notes']];
    const lines = [];
    allowances.forEach((a) => lines.push([a.date, 'Allowance', a.source, '', a.amount, '', '', a.notes || '']));
    expenses.forEach((e) => lines.push([e.date, 'Expense', e.name, store.categoryName(e.categoryId), e.amount, e.method || '', e.type || 'need', e.notes || '']));
    savings.forEach((t) => { const g = store.find('goals', t.goalId); lines.push([t.date, t.type === 'deposit' ? 'Savings deposit' : 'Savings withdrawal', g ? g.name : 'Goal', 'Savings', t.amount, '', '', t.note || '']); });
    lines.sort((a, b) => (a[0] < b[0] ? -1 : 1));
    rows.push.apply(rows, lines);
    rows.push([], ['Summary'], ['Total allowance', C.sumAmount(allowances)], ['Total expenses', C.sumAmount(expenses)], ['Net', u.round2(C.sumAmount(allowances) - C.sumAmount(expenses))]);
    u.download('pennywise-report-' + (range.from || 'start') + '-to-' + (range.to || 'end') + '.csv', '\ufeff' + rows.map((r) => r.map(u.csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    ui.toast('Report exported as CSV.');
  }

  PW.pages.reports = {
    title: 'Reports',

    render: function () {
      const range = currentRange();
      const head = ui.pageHeader('Reports', 'Understand where your money has been going.', '<button class="btn btn-soft" data-export>' + PW.icon('download', 18) + 'Export CSV</button>');
      const bar = '<div class="filters card"><select class="select" data-f="period" aria-label="Period">' + ui.options([{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }, { value: 'last', label: 'Last month' }, { value: 'three', label: 'Last 3 months' }, { value: 'custom', label: 'Custom date range' }], state.period) + '</select>' +
        (state.period === 'custom' ? '<input class="input" type="date" data-f="from" value="' + state.from + '" aria-label="From date"><input class="input" type="date" data-f="to" value="' + state.to + '" aria-label="To date">' : '') + '</div>';
      if (state.period === 'custom' && (!u.isValidISO(state.from) || !u.isValidISO(state.to) || state.from > state.to)) {
        return head + bar + '<section class="card">' + ui.empty('calendar', 'Choose a date range', 'Pick a start and end date (start must be on or before the end) to build your report.') + '</section>';
      }
      const { from, to } = range;
      const exp = C.expenses(from, to); const alw = C.allowances(from, to); const sav = C.savingsTx(from, to);
      const spent = C.sumAmount(exp); const income = C.sumAmount(alw);
      const days = Math.max(1, u.diffDays(from, to > u.todayISO() ? u.todayISO() : to) + 1);
      const totals = C.categoryTotals(exp);
      const nw = C.needWant(exp);
      const moved = C.netMovedToSavings(from, to);
      const biggest = exp.slice().sort((a, b) => b.amount - a.amount)[0];

      const stats = '<section class="stat-grid"><article class="stat card"><p class="stat-label">Income</p><p class="stat-value">' + u.money(income) + '</p><p class="stat-sub">' + u.esc(range.label) + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Expenses</p><p class="stat-value">' + u.money(spent) + '</p><p class="stat-sub">' + u.plural(exp.length, 'transaction') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Net after expenses</p><p class="stat-value ' + (income - spent < 0 ? 'text-danger' : '') + '">' + u.money(income - spent) + '</p><p class="stat-sub">Moved to savings: ' + u.money(moved) + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Average per day</p><p class="stat-value">' + u.money(spent / days) + '</p><p class="stat-sub">Over ' + u.plural(days, 'day') + '</p></article></section>';

      // A) last six months of spending ending at the report's last month
      const endKey = u.monthKey(to > u.todayISO() ? u.todayISO() : to);
      const mKeys = []; for (let i = 5; i >= 0; i--) mKeys.push(u.shiftMonth(endKey, -i));
      const monthly = PW.charts.slot((w) => PW.charts.bars(w, mKeys.map((k) => u.parseISO(k + '-01').toLocaleDateString('en-PH', { month: 'short' })), [{ name: 'Spent', values: mKeys.map((k) => C.sumAmount(C.monthExpenses(k))), color: PW.charts.palette[1] }], { label: 'Monthly spending' }));

      // B) spending per day or week inside the range
      const bk = buckets(from, to);
      const weekly = PW.charts.slot((w) => PW.charts.bars(w, bk.map((b) => b.label), [{ name: 'Spent', values: bk.map((b) => C.sumAmount(C.expenses(b.from, b.to))), color: PW.charts.palette[0] }], { label: 'Spending over time' }));

      // C) categories
      const catChart = totals.length ? PW.charts.slot(() => PW.charts.donut(totals.slice(0, 7).map((t) => ({ label: t.name, value: t.value })).concat(u.sum(totals.slice(7), (t) => t.value) > 0 ? [{ label: 'Other categories', value: u.sum(totals.slice(7), (t) => t.value) }] : []), { centerLabel: 'Spent', label: 'Spending by category' })) : '<p class="muted">No expenses in this period.</p>';

      // D) income vs expenses
      const incomeExp = PW.charts.slot((w) => PW.charts.bars(w, bk.map((b) => b.label), [{ name: 'Income', values: bk.map((b) => C.sumAmount(C.allowances(b.from, b.to))), color: PW.charts.palette[0] }, { name: 'Expenses', values: bk.map((b) => C.sumAmount(C.expenses(b.from, b.to))), color: PW.charts.palette[3] }], { label: 'Income versus expenses' }));

      // E) total savings over time
      const growth = store.state.goals.length ? PW.charts.slot((w) => PW.charts.line(w, bk.map((b) => b.label), bk.map((b) => C.totalSavings(b.to)), { label: 'Savings growth', color: PW.charts.palette[1] })) : '<p class="muted">Create a savings goal to see your savings grow here.</p>';

      // F) needs vs wants
      const needWant = spent > 0 ? PW.charts.slot(() => PW.charts.donut([{ label: 'Needs', value: nw.need, color: PW.charts.palette[0] }, { label: 'Wants', value: nw.want, color: PW.charts.palette[3] }], { centerLabel: 'Spent', label: 'Needs versus wants' })) : '<p class="muted">No expenses in this period.</p>';

      // G) midwifery education
      const mid = exp.filter(C.isMidwifery); const midTotals = C.categoryTotals(mid);
      const midChart = mid.length ? PW.charts.slot((w) => PW.charts.bars(w, midTotals.map((t) => t.name.replace('Clinical Duty ', '').replace('Other Midwifery Expenses', 'Other').replace('Medical Learning Materials', 'Learning')), [{ name: 'Spent', values: midTotals.map((t) => t.value), color: PW.charts.palette[1] }], { label: 'Midwifery education expenses' })) : '<p class="muted">No midwifery-related expenses in this period.</p>';
      const midTotal = C.sumAmount(mid);

      const c = PW.pages.dashboard.card;
      const insights = PW.insights.generate().slice(0, 6);
      const tips = insights.length ? '<ul class="tip-list">' + insights.map((t) => '<li class="tip tip-' + t.type + '">' + PW.icon(t.icon, 18) + '<span>' + u.esc(t.text) + '</span></li>').join('') + '</ul>' : '<p class="muted">No suggestions yet.</p>';

      const table = totals.length ? '<div class="table-wrap"><table class="table"><thead><tr><th>Category</th><th class="num">Total</th><th class="num">Share</th></tr></thead><tbody>' + totals.map((t) => '<tr><td>' + u.esc(t.name) + '</td><td class="num">' + u.money(t.value) + '</td><td class="num">' + u.pct((t.value / spent) * 100) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="muted">No expenses in this period.</p>';
      const summary = '<ul class="summary-list"><li><span>Transactions</span><strong>' + exp.length + '</strong></li><li><span>Total spent</span><strong>' + u.money(spent) + '</strong></li><li><span>Average per transaction</span><strong>' + u.money(exp.length ? spent / exp.length : 0) + '</strong></li><li><span>Largest expense</span><strong>' + (biggest ? u.money(biggest.amount) + ' (' + u.esc(biggest.name) + ')' : '—') + '</strong></li><li><span>Needs / wants</span><strong>' + u.money(nw.need) + ' / ' + u.money(nw.want) + '</strong></li><li><span>Money received</span><strong>' + u.money(income) + '</strong></li></ul>';

      return head + bar + stats +
        '<div class="grid-2">' + c('Monthly spending report', monthly + '<p class="muted small">Last six months</p>') + c('Spending over time', weekly + '<p class="muted small">' + (bk.length && bk[0].from === bk[0].to ? 'Per day' : bk.length && u.diffDays(bk[0].from, bk[0].to) < 7 ? 'Per week' : 'Per month') + '</p>') + '</div>' +
        '<div class="grid-2">' + c('Category breakdown', catChart) + c('Income vs. expenses', incomeExp) + '</div>' +
        '<div class="grid-2">' + c('Savings growth', growth) + c('Essential vs. non-essential', needWant) + '</div>' +
        '<div class="grid-2">' + c('Midwifery education expenses', midChart + (mid.length ? '<p class="muted">Total: <strong>' + u.money(midTotal) + '</strong> &middot; ' + u.pct(spent ? (midTotal / spent) * 100 : 0) + ' of spending</p>' : '')) + c('Smart suggestions', tips) + '</div>' +
        '<div class="grid-2">' + c('Transaction summary', summary) + c('Spending by category', table) + '</div>';
    },

    bind: function (root) {
      root.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => { state[el.dataset.f] = el.value; PW.app.refresh(); }));
      const ex = root.querySelector('[data-export]');
      if (ex) ex.addEventListener('click', () => {
        const range = currentRange();
        if (!u.isValidISO(range.from) || !u.isValidISO(range.to) || range.from > range.to) { ui.toast('Choose a valid date range first.', 'error'); return; }
        exportCsv(range, C.expenses(range.from, range.to), C.allowances(range.from, range.to), C.savingsTx(range.from, range.to));
      });
    }
  };
})();

// The home screen. Everything here is read from stored records, so it always matches the other pages.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui;

  const MESSAGES = [
    'Small, steady choices add up faster than you think.',
    'Tracking your spending is already a big step toward independence.',
    'You do not have to be perfect, just consistent.',
    'Every peso you plan is a peso working for you.',
    'Saving a little today gives you choices tomorrow.',
    'Good money habits are built one day at a time.',
    'Spending with a plan feels much lighter than spending with worry.',
    'You are learning to take care of yourself, and that matters.',
    'A budget is not a limit on your life, it is a map for it.',
    'Progress counts, even when it is small.'
  ];

  function dayOfYear(d) { return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000); }

  // Newest first: allowance, expenses and savings moves mixed together.
  function recentActivity(limit) {
    const rows = [];
    PW.store.state.allowances.forEach((a) => rows.push({ kind: 'income', title: a.source, sub: 'Allowance', date: a.date, amount: a.amount, at: a.createdAt || '' }));
    PW.store.state.expenses.forEach((e) => rows.push({ kind: 'expense', title: e.name, sub: PW.store.categoryName(e.categoryId), date: e.date, amount: e.amount, at: e.createdAt || '' }));
    PW.store.state.savingsTx.forEach((t) => {
      const g = PW.store.find('goals', t.goalId);
      rows.push({ kind: t.type === 'deposit' ? 'saving-in' : 'saving-out', title: t.type === 'deposit' ? 'Saved to ' + (g ? g.name : 'goal') : 'Taken from ' + (g ? g.name : 'goal'), sub: 'Savings', date: t.date, amount: t.amount, at: t.createdAt || '' });
    });
    rows.sort((a, b) => (a.date === b.date ? (a.at < b.at ? 1 : -1) : a.date < b.date ? 1 : -1));
    return rows.slice(0, limit);
  }

  function rowHtml(r) {
    const map = {
      income: ['arrowDown', 'is-in', u.money(r.amount, { sign: true })],
      expense: ['arrowUp', 'is-out', '-' + u.money(r.amount)],
      'saving-in': ['piggy', 'is-save', u.money(r.amount)],
      'saving-out': ['piggy', 'is-save', u.money(r.amount)]
    }[r.kind];
    return '<li class="tx-row"><span class="tx-icon ' + map[1] + '">' + PW.icon(map[0], 18) + '</span>' +
      '<div class="tx-main"><strong>' + u.esc(r.title) + '</strong><span class="muted">' + u.esc(r.sub) + ' &middot; ' + u.formatDate(r.date, 'day') + '</span></div>' +
      '<span class="tx-amount ' + map[1] + '">' + map[2] + '</span></li>';
  }

  PW.pages.dashboard = {
    title: 'Dashboard',

    render: function () {
      const st = PW.store.state; const s = st.settings;
      const key = PW.app.month; const now = new Date();
      const hour = now.getHours();
      const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
      const name = s.displayName ? ', ' + u.esc(s.displayName) : '';
      const b = u.monthBounds(key);
      const monthList = C.monthExpenses(key);
      const income = C.monthIncome(key);
      const spent = C.sumAmount(monthList);
      const usage = C.monthlyBudgetUsage(key);
      const daily = C.dailyAllowance(key);
      const isCurrent = key === u.monthKey(u.todayISO());
      const empty = !st.allowances.length && !st.expenses.length;

      // Alerts for budget lines that need attention.
      let alerts = '';
      if (s.notifications.budgetAlerts) {
        const rows = C.envelopeUsage(key).rows.filter((r) => r.status === 'over' || r.status === 'warn');
        if (rows.length) {
          alerts = '<a class="banner banner-warn" href="#/budget">' + PW.icon('alert', 20) + '<span>' + rows.map((r) => u.esc(r.budget.name) + (r.status === 'over' ? ' is over its limit' : ' is nearly at its limit')).slice(0, 2).join('; ') + (rows.length > 2 ? ' and ' + (rows.length - 2) + ' more' : '') + '. See your budget.</span></a>';
        }
      }

      const hero =
        '<section class="hero">' +
        '<div class="hero-main card">' +
        '<p class="hero-date">' + u.formatDate(u.todayISO(), 'long') + '</p>' +
        '<h1 class="hero-title">' + greet + name + '!</h1>' +
        '<p class="hero-sub">Let\'s make your money work smarter today.</p>' +
        '<p class="hero-note">' + PW.icon('leaf', 16) + MESSAGES[dayOfYear(now) % MESSAGES.length] + '</p>' +
        ui.monthSwitcher(key) +
        '</div>' +
        '<div class="daily card">' +
        '<p class="daily-label">' + (isCurrent ? 'You can spend today' : 'Daily budget for ' + u.monthLabel(key)) + '</p>' +
        (daily.days > 0 ? '<p class="daily-amount">' + u.money(daily.amount) + '</p>' : '<p class="daily-amount daily-none">&mdash;</p>') +
        '<p class="daily-sub">' + (daily.days > 0
          ? u.money(daily.spendable) + ' left &divide; ' + u.plural(daily.days, 'day') + (daily.basis === 'balance' && usage.budget > 0 ? '<br>Limited by your available balance' : '')
          : 'This month has already ended.') + '</p>' +
        (isCurrent ? '<p class="daily-foot">Spent so far today: <strong>' + u.money(daily.spentToday) + '</strong></p>' : '') +
        '</div></section>';

      const cards =
        '<section class="stat-grid">' +
        stat('wallet', 'Available balance', u.money(C.balance()), 'After savings set aside', 'primary') +
        stat('arrowDown', 'Allowance received', u.money(income), u.monthLabel(key) + ' &middot; all time ' + u.money(C.sumAmount(st.allowances))) +
        stat('arrowUp', 'Total expenses', u.money(spent), u.plural(monthList.length, 'transaction') + ' in ' + u.monthLabel(key).split(' ')[0]) +
        stat('piggy', 'Total savings', u.money(C.totalSavings()), u.plural(st.goals.length, 'goal')) +
        '</section>';

      // Budget overview.
      let budgetCard;
      if (usage.budget > 0) {
        budgetCard = '<div class="budget-figures">' +
          fig('Monthly budget', u.money(usage.budget)) + fig('Spent', u.money(usage.spent)) +
          fig(usage.remaining < 0 ? 'Over by' : 'Remaining', u.money(Math.abs(usage.remaining)), usage.remaining < 0 ? 'text-danger' : '') + '</div>' +
          ui.progress(usage.pct, usage.status) +
          '<p class="progress-note"><strong>' + u.pct(usage.pct) + '</strong> of your budget used &middot; ' + ui.statusText[usage.status] + '</p>';
      } else {
        budgetCard = ui.empty('pie', 'No monthly budget yet', 'Set an amount to see how much of it you have used.', '<a class="btn btn-soft" href="#/budget">Set a budget</a>');
      }

      // Spending breakdown donut (top six categories, the rest grouped).
      const totals = C.categoryTotals(monthList);
      const top = totals.slice(0, 6).map((t) => ({ label: t.name, value: t.value }));
      const rest = u.sum(totals.slice(6), (t) => t.value);
      if (rest > 0) top.push({ label: 'Other categories', value: rest });
      const breakdown = totals.length
        ? PW.charts.slot(() => PW.charts.donut(top, { centerLabel: 'Spent', label: 'Spending by category' }))
        : ui.empty('pie', 'Nothing spent yet', 'Your categories will show up here once you record an expense.');

      const activity = recentActivity(7);
      const recent = activity.length ? '<ul class="tx-list">' + activity.map(rowHtml).join('') + '</ul>' : ui.empty('receipt', 'No transactions yet', 'Record your allowance or an expense to see it here.');

      const goals = st.goals.slice().sort((a, b2) => C.goalProgress(b2).pct - C.goalProgress(a).pct).slice(0, 3);
      const savings = goals.length ? goals.map((g) => {
        const p = C.goalProgress(g);
        return '<div class="goal-mini"><div class="goal-mini-top"><strong>' + u.esc(g.name) + '</strong><span>' + u.pct(p.pct) + '</span></div>' + ui.progress(p.pct, p.done ? 'ok' : 'ok') +
          '<p class="muted">' + u.money(p.saved) + ' of ' + u.money(g.target) + '</p></div>';
      }).join('') : ui.empty('target', 'No savings goals yet', 'Start with a small emergency fund.', '<a class="btn btn-soft" href="#/savings">Create a goal</a>');

      const tips = PW.insights.generate(key).slice(0, 4);
      const tipsHtml = tips.length ? '<ul class="tip-list">' + tips.map((t) => '<li class="tip tip-' + t.type + '">' + PW.icon(t.icon, 18) + '<span>' + u.esc(t.text) + '</span></li>').join('') + '</ul>' : ui.empty('bulb', 'No tips yet', 'Add some records and tips will appear here.');

      const up = C.upcoming(14).slice(0, 4);
      const next = C.nextAllowance();
      let comingUp = '';
      if (up.length) comingUp += up.map((it) => '<li class="tx-row"><span class="tx-icon is-warn">' + PW.icon(it.kind === 'requirement' ? 'flag' : 'clock', 18) + '</span><div class="tx-main"><strong>' + u.esc(it.title) + '</strong><span class="muted">Due ' + u.formatDate(it.date, 'day') + ' (' + u.relativeDay(it.date) + ')</span></div><span class="tx-amount">' + (it.amount ? u.money(it.amount) : '') + '</span></li>').join('');
      if (next) comingUp += '<li class="tx-row"><span class="tx-icon is-in">' + PW.icon('wallet', 18) + '</span><div class="tx-main"><strong>Next ' + u.esc(next.source.toLowerCase()) + '</strong><span class="muted">' + (next.overdue ? 'Expected ' + u.formatDate(next.date, 'day') + ' (already due)' : 'Expected ' + u.formatDate(next.date, 'day') + ' (' + u.relativeDay(next.date) + ')') + '</span></div><span class="tx-amount is-in">' + u.money(next.amount) + '</span></li>';
      const comingHtml = comingUp ? '<ul class="tx-list">' + comingUp + '</ul>' : '<p class="muted">Nothing due in the next two weeks.</p>';

      const welcome = empty ? '<div class="banner banner-info">' + PW.icon('info', 20) + '<span>Welcome! Start by <a href="#/allowance">adding your allowance</a>, then record your first <a href="#/expenses">expense</a>.</span></div>' : '';

      return alerts + welcome + hero + cards +
        '<div class="grid-2">' +
        card('Budget overview', budgetCard, '<a class="link" href="#/budget">Details</a>') +
        card('Spending breakdown', breakdown) +
        '</div><div class="grid-2">' +
        card('Recent transactions', recent, '<a class="link" href="#/expenses">View all</a>') +
        card('Savings progress', savings, '<a class="link" href="#/savings">Manage</a>') +
        '</div><div class="grid-2">' +
        card('Financial tips', tipsHtml) +
        card('Coming up', comingHtml, '<a class="link" href="#/calendar">Calendar</a>') +
        '</div>';
    },

    bind: function () { /* the shared handlers in app.js cover the month switcher and links */ }
  };

  function stat(icon, label, value, sub, tone) {
    return '<article class="stat card' + (tone ? ' stat-' + tone : '') + '"><span class="stat-icon">' + PW.icon(icon, 20) + '</span><p class="stat-label">' + label + '</p><p class="stat-value">' + value + '</p><p class="stat-sub">' + sub + '</p></article>';
  }
  function fig(label, value, cls) { return '<div class="fig"><span class="muted">' + label + '</span><strong class="' + (cls || '') + '">' + value + '</strong></div>'; }
  function card(title, body, action) {
    return '<section class="card"><div class="card-head"><h2>' + title + '</h2>' + (action || '') + '</div>' + body + '</section>';
  }
  PW.pages.dashboard.card = card;
  PW.pages.dashboard.fig = fig;
  PW.pages.dashboard.rowHtml = rowHtml;
})();

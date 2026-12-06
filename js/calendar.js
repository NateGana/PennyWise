// Financial calendar: everything that happened (or is due) on each day of the month.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  let selected = null;

  // Collect what happened on every date of a month in one pass so the grid and the day panel agree.
  function eventsFor(key) {
    const b = u.monthBounds(key); const map = {};
    const put = (date, kind, item) => { (map[date] = map[date] || { income: [], expense: [], saving: [], due: [] })[kind].push(item); };
    C.allowances(b.start, b.end).forEach((a) => put(a.date, 'income', a));
    C.expenses(b.start, b.end).forEach((e) => put(e.date, 'expense', e));
    C.savingsTx(b.start, b.end).forEach((t) => put(t.date, 'saving', t));
    store.state.requirements.forEach((r) => { if (r.deadline && r.deadline >= b.start && r.deadline <= b.end) put(r.deadline, 'due', { type: 'requirement', r: r }); });
    store.state.reminders.forEach((r) => { if (r.date >= b.start && r.date <= b.end) put(r.date, 'due', { type: 'reminder', r: r }); });
    return map;
  }

  function reminderForm(date, existing) {
    const r = existing || {};
    ui.modal({
      title: existing ? 'Edit reminder' : 'Add financial reminder', submitText: existing ? 'Save changes' : 'Add reminder',
      html: '<div class="field"><label for="rm-title">What is due?</label><input class="input" id="rm-title" name="title" maxlength="80" placeholder="e.g. Pay lab fee" value="' + u.esc(r.title || '') + '"></div>' +
        '<div class="field-row"><div class="field"><label for="rm-date">Date</label><input class="input" type="date" id="rm-date" name="date" value="' + (r.date || date) + '"></div>' +
        '<div class="field"><label for="rm-amount">Amount (optional)</label><input class="input" id="rm-amount" name="amount" inputmode="decimal" value="' + (r.amount || '') + '" placeholder="0.00"></div></div>' +
        '<div class="field"><label for="rm-notes">Notes (optional)</label><input class="input" id="rm-notes" name="notes" maxlength="200" value="' + u.esc(r.notes || '') + '"></div>',
      onSubmit: function (v, api) {
        const errs = {}; const amount = v.amount === '' ? 0 : u.parseAmount(v.amount);
        if (!v.title) errs.title = 'Add a short title.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.';
        if (isNaN(amount)) errs.amount = 'Enter a number, or leave it empty.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const rec = { title: v.title, date: v.date, amount: amount, notes: v.notes };
        if (existing) store.update('reminders', r.id, rec); else store.add('reminders', rec);
        ui.toast('Reminder saved.'); selected = v.date; PW.app.refresh();
      }
    });
  }

  function dayPanel(date, map) {
    const ev = map[date] || { income: [], expense: [], saving: [], due: [] };
    const spent = C.sumAmount(ev.expense); const income = C.sumAmount(ev.income);
    const empty = !ev.income.length && !ev.expense.length && !ev.saving.length && !ev.due.length;
    let html = '<div class="card-head"><h2>' + u.formatDate(date, 'long') + '</h2></div>';
    html += '<div class="day-summary"><div><span class="muted">Received</span><strong class="is-in">' + u.money(income) + '</strong></div><div><span class="muted">Spent</span><strong class="is-out">' + u.money(spent) + '</strong></div></div>';
    const li = (icon, cls, title, sub, amt, extra) => '<li class="tx-row"><span class="tx-icon ' + cls + '">' + PW.icon(icon, 18) + '</span><div class="tx-main"><strong>' + u.esc(title) + '</strong><span class="muted">' + u.esc(sub) + '</span></div><span class="tx-amount ' + cls + '">' + amt + '</span>' + (extra || '') + '</li>';
    let rows = '';
    ev.income.forEach((a) => { rows += li('arrowDown', 'is-in', a.source, 'Allowance received', u.money(a.amount, { sign: true })); });
    ev.expense.forEach((e) => { rows += li('arrowUp', 'is-out', e.name, store.categoryName(e.categoryId), '-' + u.money(e.amount)); });
    ev.saving.forEach((t) => { const g = store.find('goals', t.goalId); rows += li('piggy', 'is-save', (t.type === 'deposit' ? 'Saved to ' : 'Withdrawn from ') + (g ? g.name : 'goal'), 'Savings', (t.type === 'deposit' ? '' : '-') + u.money(t.amount)); });
    ev.due.forEach((d) => {
      if (d.type === 'requirement') rows += li('flag', 'is-warn', d.r.name, 'School deadline · ' + (STATUS_LABEL[d.r.status] || ''), d.r.estimated ? u.money(d.r.estimated) : '');
      else rows += li('clock', 'is-warn', d.r.title, d.r.notes || 'Reminder', d.r.amount ? u.money(d.r.amount) : '', '<span class="row-actions"><button class="icon-btn" data-edit-rem="' + d.r.id + '" aria-label="Edit reminder">' + PW.icon('edit', 16) + '</button><button class="icon-btn danger" data-del-rem="' + d.r.id + '" aria-label="Delete reminder">' + PW.icon('trash', 16) + '</button></span>');
    });
    html += empty ? '<p class="muted">Nothing recorded on this day.</p>' : '<ul class="tx-list">' + rows + '</ul>';
    html += '<div class="day-actions">' + (date <= u.todayISO() ? '<button class="btn btn-soft btn-sm" data-add-exp>' + PW.icon('plus', 16) + 'Add expense</button>' : '') + '<button class="btn btn-soft btn-sm" data-add-rem>' + PW.icon('flag', 16) + 'Add reminder</button></div>';
    return html;
  }
  const STATUS_LABEL = { not_purchased: 'Not purchased', partial: 'Partly paid', completed: 'Completed' };

  PW.pages.calendar = {
    title: 'Calendar',

    render: function () {
      const key = PW.app.month; const b = u.monthBounds(key); const today = u.todayISO();
      if (!selected || u.monthKey(selected) !== key) selected = (u.monthKey(today) === key) ? today : b.start;
      const map = eventsFor(key);
      const first = new Date(b.year, b.month - 1, 1).getDay();
      const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      let cells = dows.map((d) => '<div class="cal-dow">' + d + '</div>').join('');
      for (let i = 0; i < first; i++) cells += '<div class="cal-cell is-blank"></div>';
      for (let d = 1; d <= b.days; d++) {
        const date = key + '-' + u.pad(d); const ev = map[date];
        const dots = ev ? (ev.income.length ? '<i class="dot-in"></i>' : '') + (ev.expense.length ? '<i class="dot-out"></i>' : '') + (ev.saving.length ? '<i class="dot-save"></i>' : '') + (ev.due.length ? '<i class="dot-due"></i>' : '') : '';
        const amt = ev && ev.expense.length ? '<span class="cal-amt">-' + u.money(C.sumAmount(ev.expense)).replace(/\.00$/, '') + '</span>' : '';
        cells += '<button class="cal-cell' + (date === today ? ' is-today' : '') + (date === selected ? ' is-selected' : '') + '" data-date="' + date + '" aria-label="' + u.formatDate(date, 'long') + '"><span class="cal-num">' + d + '</span><span class="cal-dots">' + dots + '</span>' + amt + '</button>';
      }
      const head = ui.pageHeader('Calendar', 'See what happened on any day, and what is coming.', '<div class="month-switch"><button class="icon-btn" data-month-shift="-1" aria-label="Previous month">' + PW.icon('chevL', 18) + '</button><span class="month-label">' + u.esc(u.monthLabel(key)) + '</span><button class="icon-btn" data-month-shift="1" aria-label="Next month">' + PW.icon('chevR', 18) + '</button></div><button class="btn btn-ghost" data-today>Today</button>');
      const legend = '<ul class="legend legend-inline cal-legend"><li><i class="dot-in"></i>Allowance</li><li><i class="dot-out"></i>Expenses</li><li><i class="dot-save"></i>Savings</li><li><i class="dot-due"></i>Deadlines</li></ul>';
      return head + '<div class="cal-layout"><section class="card cal-card"><div class="cal-grid">' + cells + '</div>' + legend + '</section><section class="card day-panel" id="day-panel">' + dayPanel(selected, map) + '</section></div>';
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const cell = ev.target.closest('[data-date]');
        if (cell) { selected = cell.dataset.date; PW.app.refresh(); const p = document.getElementById('day-panel'); if (p && window.innerWidth < 900) p.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-today')) { PW.app.month = u.monthKey(u.todayISO()); selected = u.todayISO(); PW.app.refresh(); }
        else if (t.hasAttribute('data-add-rem')) reminderForm(selected);
        else if (t.hasAttribute('data-add-exp')) PW.pages.expenses.openForm(null, { date: selected });
        else if (t.dataset.editRem) reminderForm(selected, store.find('reminders', t.dataset.editRem));
        else if (t.dataset.delRem) ui.confirm({ title: 'Delete reminder?', message: 'This reminder will be removed from your calendar.', confirmText: 'Delete' }).then((ok) => { if (ok) { store.remove('reminders', t.dataset.delRem); ui.toast('Reminder deleted.'); PW.app.refresh(); } });
      });
    }
  };
})();

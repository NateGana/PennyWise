// Midwifery student planner: school requirements, a clinical duty budget, upcoming deadlines,
// and a comparison of estimated vs actual costs. Purchases are saved as real expenses,
// so the balance, budget and reports all pick them up automatically.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  let tab = 'requirements';
  const reqFilter = { status: '', priority: '', type: '' };

  const TYPES = ['Required Materials', 'Uniform', 'Clinical Supplies', 'Books', 'Laboratory', 'School Fees', 'Other'];
  // Which expense category a requirement's purchases are filed under.
  const TYPE_CATEGORY = { 'Required Materials': 'clinical-requirements', Uniform: 'uniform', 'Clinical Supplies': 'clinical-supplies', Books: 'medical-learning', Laboratory: 'lab-fees', 'School Fees': 'tuition', Other: 'midwifery-other' };
  const PRIORITIES = ['Low', 'Medium', 'High'];
  const STATUS = { not_purchased: 'Not purchased', partial: 'Partially purchased', completed: 'Completed' };
  const DUTY_TYPES = [
    { id: 'transport', label: 'Transportation', category: 'duty-transport' },
    { id: 'food', label: 'Food during duty', category: 'food' },
    { id: 'water', label: 'Water and snacks', category: 'drinking-water' },
    { id: 'uniform', label: 'Uniform maintenance', category: 'laundry' },
    { id: 'supplies', label: 'Required supplies', category: 'clinical-supplies' },
    { id: 'other', label: 'Other duty expenses', category: 'midwifery-other' }
  ];
  const statusKind = { not_purchased: 'neutral', partial: 'warn', completed: 'good' };
  const prioKind = { Low: 'neutral', Medium: 'warn', High: 'danger' };

  // ---- requirements ----
  function reqForm(existing) {
    const r = existing || {};
    ui.modal({
      title: existing ? 'Edit requirement' : 'Add requirement', submitText: existing ? 'Save changes' : 'Add requirement', className: 'modal-wide',
      html: '<div class="field"><label for="r-name">Requirement name</label><input class="input" id="r-name" name="name" maxlength="80" placeholder="e.g. Midwifery uniform set" value="' + u.esc(r.name || '') + '"></div>' +
        '<div class="field-row"><div class="field"><label for="r-type">Type</label><select class="select" id="r-type" name="type">' + ui.options(TYPES, r.type || TYPES[0]) + '</select></div>' +
        '<div class="field"><label for="r-deadline">Deadline (optional)</label><input class="input" type="date" id="r-deadline" name="deadline" value="' + (r.deadline || '') + '"></div></div>' +
        '<div class="field-row"><div class="field"><label for="r-est">Estimated cost (' + u.currencySymbol() + ')</label><input class="input" id="r-est" name="estimated" inputmode="decimal" value="' + (r.estimated != null ? r.estimated : '') + '" placeholder="0.00"></div>' +
        '<div class="field"><label for="r-act">Actual cost so far (' + u.currencySymbol() + ')</label><input class="input" id="r-act" name="actual" inputmode="decimal" value="' + (r.actual || '') + '" placeholder="0.00"><p class="hint">Use "Record purchase" to also add it to your expenses.</p></div></div>' +
        '<div class="field-row"><div class="field"><label for="r-prio">Priority</label><select class="select" id="r-prio" name="priority">' + ui.options(PRIORITIES, r.priority || 'Medium') + '</select></div>' +
        '<div class="field"><label for="r-status">Status</label><select class="select" id="r-status" name="status">' + ui.options(Object.keys(STATUS).map((k) => ({ value: k, label: STATUS[k] })), r.status || 'not_purchased') + '</select></div></div>' +
        '<div class="field"><label for="r-notes">Notes (optional)</label><textarea class="textarea" id="r-notes" name="notes" rows="2" maxlength="300">' + u.esc(r.notes || '') + '</textarea></div>',
      onSubmit: function (v, api) {
        const errs = {}; const est = u.parseAmount(v.estimated); const act = v.actual === '' ? 0 : u.parseAmount(v.actual);
        if (!v.name) errs.name = 'Name this requirement.';
        if (isNaN(est)) errs.estimated = 'Enter an estimated cost, like 1500.';
        if (isNaN(act)) errs.actual = 'Enter a number, or leave it empty.';
        if (v.deadline && !u.isValidISO(v.deadline)) errs.deadline = 'Pick a valid date.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const rec = { name: v.name, type: v.type, estimated: est, actual: act, deadline: v.deadline, priority: v.priority, status: v.status, notes: v.notes };
        if (existing) { store.update('requirements', r.id, rec); ui.toast('Requirement updated.'); }
        else { store.add('requirements', rec); ui.toast('Requirement added.'); }
        PW.app.refresh();
      }
    });
  }

  function purchaseForm(r) {
    const today = u.todayISO(); const left = Math.max(0, u.round2(r.estimated - (r.actual || 0)));
    const catId = TYPE_CATEGORY[r.type] || 'midwifery-other';
    ui.modal({
      title: 'Record purchase', submitText: 'Save purchase',
      intro: u.esc(r.name) + ' &middot; estimated ' + u.money(r.estimated) + ', paid so far ' + u.money(r.actual || 0) + '. This is saved as an expense under ' + u.esc(store.categoryName(catId)) + '.',
      html: '<div class="field-row"><div class="field"><label for="p-amount">Amount paid (' + u.currencySymbol() + ')</label><input class="input" id="p-amount" name="amount" inputmode="decimal" value="' + (left || '') + '"></div>' +
        '<div class="field"><label for="p-date">Date</label><input class="input" type="date" id="p-date" name="date" max="' + today + '" value="' + today + '"></div></div>' +
        '<div class="field"><label for="p-method">Paid with</label><select class="select" id="p-method" name="method">' + ui.options(store.METHODS, 'Cash') + '</select></div>' +
        '<label class="check"><input type="checkbox" name="complete" checked><span>This completes the requirement</span></label>',
      onSubmit: function (v, api) {
        const amount = u.parseAmount(v.amount); const errs = {};
        if (!(amount > 0)) errs.amount = 'Enter an amount greater than zero.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.'; else if (v.date > today) errs.date = 'Use today or an earlier date.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const saved = store.add('expenses', { name: r.name, amount: amount, categoryId: catId, date: v.date, method: v.method, type: 'need', notes: 'School requirement', reqId: r.id });
        store.update('requirements', r.id, { actual: u.round2((r.actual || 0) + amount), status: v.complete ? 'completed' : 'partial' });
        ui.toast('Purchase recorded.');
        const alert = store.state.settings.notifications.budgetAlerts ? C.budgetAlertFor(saved) : null;
        if (alert) setTimeout(() => ui.toast(alert, 'warn'), 400);
        PW.app.refresh();
      }
    });
  }

  async function removeReq(id) {
    const r = store.find('requirements', id); if (!r) return;
    const linked = store.state.expenses.filter((e) => e.reqId === id).length;
    const ok = await ui.confirm({ title: 'Delete requirement?', message: '"' + u.esc(r.name) + '" will be removed.' + (linked ? ' The ' + u.plural(linked, 'expense') + ' you recorded for it will stay in your expenses.' : ''), confirmText: 'Delete' });
    if (!ok) return;
    store.state.expenses.forEach((e) => { if (e.reqId === id) delete e.reqId; });
    store.remove('requirements', id); ui.toast('Requirement deleted.'); PW.app.refresh();
  }

  function deadlineText(d) {
    if (!d) return '<span class="muted">No deadline</span>';
    const n = u.diffDays(u.todayISO(), d);
    const cls = n < 0 ? 'text-danger' : n <= 7 ? 'text-warn' : 'muted';
    return '<span class="' + cls + '">' + PW.icon('clock', 14) + ' ' + u.formatDate(d, 'day') + ' (' + (n < 0 ? 'overdue by ' + u.plural(-n, 'day') : u.relativeDay(d)) + ')</span>';
  }

  function reqCard(r) {
    const pct = r.estimated > 0 ? (r.actual / r.estimated) * 100 : (r.actual > 0 ? 100 : 0);
    const diff = u.round2((r.actual || 0) - r.estimated);
    return '<article class="card req-card"><div class="req-top"><div><h3>' + u.esc(r.name) + '</h3><p class="muted">' + u.esc(r.type) + '</p></div><div class="row-actions">' +
      '<button class="icon-btn" data-edit="' + r.id + '" aria-label="Edit">' + PW.icon('edit', 18) + '</button><button class="icon-btn danger" data-del="' + r.id + '" aria-label="Delete">' + PW.icon('trash', 18) + '</button></div></div>' +
      '<div class="chips">' + ui.badge(STATUS[r.status] || 'Not purchased', statusKind[r.status] || 'neutral') + ui.badge(r.priority + ' priority', prioKind[r.priority] || 'neutral') + (r.sample ? ui.badge('Sample', 'neutral') : '') + '</div>' +
      ui.progress(pct, pct > 100 ? 'over' : 'ok') +
      '<div class="budget-nums"><div><span class="muted">Estimated</span><strong>' + u.money(r.estimated) + '</strong></div><div><span class="muted">Actual</span><strong>' + u.money(r.actual || 0) + '</strong></div>' +
      '<div><span class="muted">' + (r.status === 'completed' ? (diff > 0 ? 'Over by' : 'Saved') : 'Still needed') + '</span><strong>' + u.money(r.status === 'completed' ? Math.abs(diff) : Math.max(0, r.estimated - (r.actual || 0))) + '</strong></div></div>' +
      '<p class="small">' + deadlineText(r.deadline) + '</p>' +
      (r.status !== 'completed' ? '<div class="goal-actions"><button class="btn btn-primary btn-sm" data-buy="' + r.id + '">' + PW.icon('cart', 16) + 'Record purchase</button><button class="btn btn-soft btn-sm" data-done="' + r.id + '">Mark completed</button></div>' : '') + '</article>';
  }

  // ---- clinical duty ----
  function dutyForm(existing) {
    const e = existing || {}; const today = u.todayISO();
    ui.modal({
      title: existing ? 'Edit duty expense' : 'Log duty expense', submitText: existing ? 'Save changes' : 'Save expense',
      html: '<div class="field"><label for="d-type">What was it for?</label><select class="select" id="d-type" name="dutyType">' + ui.options(DUTY_TYPES.map((d) => ({ value: d.id, label: d.label })), e.dutyType || 'transport') + '</select></div>' +
        '<div class="field-row"><div class="field"><label for="d-amount">Amount (' + u.currencySymbol() + ')</label><input class="input" id="d-amount" name="amount" inputmode="decimal" value="' + (e.amount != null ? e.amount : '') + '" placeholder="0.00"></div>' +
        '<div class="field"><label for="d-date">Date</label><input class="input" type="date" id="d-date" name="date" max="' + today + '" value="' + (e.date || today) + '"></div></div>' +
        '<div class="field"><label for="d-note">Details (optional)</label><input class="input" id="d-note" name="name" maxlength="80" placeholder="e.g. Jeepney to the hospital" value="' + u.esc(e.name && e.name !== labelFor(e.dutyType) ? e.name : '') + '"></div>' +
        '<div class="field"><label for="d-method">Paid with</label><select class="select" id="d-method" name="method">' + ui.options(store.METHODS, e.method || 'Cash') + '</select></div>',
      onSubmit: function (v, api) {
        const amount = u.parseAmount(v.amount); const errs = {};
        if (!(amount > 0)) errs.amount = 'Enter an amount greater than zero.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.'; else if (v.date > today) errs.date = 'Use today or an earlier date.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const d = DUTY_TYPES.find((x) => x.id === v.dutyType) || DUTY_TYPES[5];
        const rec = { name: v.name || 'Duty: ' + d.label.toLowerCase(), amount: amount, categoryId: d.category, date: v.date, method: v.method, type: 'need', duty: true, dutyType: d.id };
        if (existing) { store.update('expenses', e.id, rec); ui.toast('Duty expense updated.'); }
        else { const saved = store.add('expenses', Object.assign({ notes: '' }, rec)); ui.toast('Duty expense saved.'); const a = store.state.settings.notifications.budgetAlerts ? C.budgetAlertFor(saved) : null; if (a) setTimeout(() => ui.toast(a, 'warn'), 400); }
        PW.app.refresh();
      }
    });
  }
  function labelFor(id) { const d = DUTY_TYPES.find((x) => x.id === id); return d ? 'Duty: ' + d.label.toLowerCase() : ''; }

  function dutyBudgetForm() {
    ui.modal({
      title: 'Clinical duty budget', submitText: 'Save', intro: 'How much you plan to spend on duty-related costs each month.',
      html: '<div class="field"><label for="db-amount">Monthly duty budget (' + u.currencySymbol() + ')</label><input class="input" id="db-amount" name="amount" inputmode="decimal" value="' + (store.state.settings.dutyBudget || '') + '" placeholder="0.00"></div>',
      onSubmit: function (v, api) {
        const val = v.amount === '' ? 0 : u.parseAmount(v.amount);
        if (isNaN(val)) { api.errors({ amount: 'Enter a number such as 600.' }); return false; }
        store.state.settings.dutyBudget = val; store.save(); ui.toast('Duty budget saved.'); PW.app.refresh();
      }
    });
  }

  // ---- tabs ----
  function reqTab() {
    let list = store.state.requirements.slice();
    if (reqFilter.status) list = list.filter((r) => r.status === reqFilter.status);
    if (reqFilter.priority) list = list.filter((r) => r.priority === reqFilter.priority);
    if (reqFilter.type) list = list.filter((r) => r.type === reqFilter.type);
    list.sort((a, b) => (a.status === 'completed') - (b.status === 'completed') || (a.deadline || '9999') .localeCompare(b.deadline || '9999'));
    const bar = '<div class="filters card"><select class="select" data-rf="status" aria-label="Status"><option value="">Any status</option>' + ui.options(Object.keys(STATUS).map((k) => ({ value: k, label: STATUS[k] })), reqFilter.status) + '</select>' +
      '<select class="select" data-rf="priority" aria-label="Priority"><option value="">Any priority</option>' + ui.options(PRIORITIES, reqFilter.priority) + '</select>' +
      '<select class="select" data-rf="type" aria-label="Type"><option value="">Any type</option>' + ui.options(TYPES, reqFilter.type) + '</select></div>';
    if (!store.state.requirements.length) return ui.empty('book', 'No requirements yet', 'List your uniforms, books, lab fees and clinical supplies with their estimated costs and deadlines.', '<button class="btn btn-primary" data-add-req>' + PW.icon('plus', 18) + 'Add requirement</button>');
    return bar + (list.length ? '<div class="req-grid">' + list.map(reqCard).join('') + '</div>' : ui.empty('search', 'No requirements match', 'Try changing the filters.'));
  }

  function dutyTab() {
    const key = PW.app.month; const b = u.monthBounds(key);
    const list = C.expenses(b.start, b.end).filter((e) => e.duty).sort((a, c) => (a.date < c.date ? 1 : -1));
    const total = C.sumAmount(list); const budget = store.state.settings.dutyBudget || 0; const status = C.status(total, budget);
    const byType = DUTY_TYPES.map((d) => ({ d: d, value: u.sum(list.filter((e) => e.dutyType === d.id), (e) => e.amount) }));
    const head = '<section class="card"><div class="card-head"><h2>Clinical duty budget &middot; ' + u.esc(u.monthLabel(key)) + '</h2><button class="btn btn-soft" data-duty-budget>' + PW.icon('edit', 16) + (budget > 0 ? 'Edit' : 'Set budget') + '</button></div>' +
      '<div class="budget-figures">' + PW.pages.dashboard.fig('Budget', budget > 0 ? u.money(budget) : 'Not set') + PW.pages.dashboard.fig('Spent on duty', u.money(total)) + PW.pages.dashboard.fig(total > budget ? 'Over by' : 'Remaining', budget > 0 ? u.money(Math.abs(budget - total)) : '—', total > budget && budget > 0 ? 'text-danger' : '') + '</div>' +
      (budget > 0 ? ui.progress((total / budget) * 100, status) + '<p class="progress-note">' + ui.statusText[status] + '</p>' : '<p class="muted">Set a duty budget to see how you are doing.</p>') + '</section>';
    const types = '<section class="card"><div class="card-head"><h2>Where it went</h2></div><ul class="cat-bars">' + byType.map((t) => '<li><div class="cat-bars-top"><span>' + u.esc(t.d.label) + '</span><strong>' + u.money(t.value) + '</strong></div>' + ui.progress(total ? (t.value / total) * 100 : 0, 'ok') + '</li>').join('') + '</ul></section>';
    const rows = list.length ? '<ul class="exp-list">' + list.map((e) => '<li class="exp-row"><div class="exp-main"><strong>' + u.esc(e.name) + '</strong><span class="muted">' + u.esc(labelFor(e.dutyType).replace('Duty: ', '')) + ' &middot; ' + u.formatDate(e.date) + '</span></div><div class="exp-side"></div><strong class="tx-amount is-out">-' + u.money(e.amount) + '</strong><div class="row-actions"><button class="icon-btn" data-edit-duty="' + e.id + '" aria-label="Edit">' + PW.icon('edit', 18) + '</button><button class="icon-btn danger" data-del-duty="' + e.id + '" aria-label="Delete">' + PW.icon('trash', 18) + '</button></div></li>').join('') + '</ul>' : ui.empty('heart', 'No duty expenses this month', 'Log transportation, meals and supplies for your clinical duty days.', '<button class="btn btn-primary" data-add-duty>' + PW.icon('plus', 18) + 'Log duty expense</button>');
    return head + '<div class="split"><section class="card"><div class="card-head"><h2>Duty expenses</h2></div>' + rows + '</section>' + types + '</div>';
  }

  function upcomingTab() {
    const today = u.todayISO();
    const reqs = store.state.requirements.filter((r) => r.status !== 'completed').map((r) => ({ kind: 'Requirement', title: r.name, date: r.deadline, amount: Math.max(0, r.estimated - (r.actual || 0)), sub: r.type + ' · ' + r.priority + ' priority' }));
    const rems = store.state.reminders.filter((r) => r.date >= today).map((r) => ({ kind: 'Reminder', title: r.title, date: r.date, amount: r.amount || 0, sub: r.notes || 'Financial reminder' }));
    const all = reqs.concat(rems);
    const groups = [['Overdue', all.filter((i) => i.date && i.date < today)], ['Next 7 days', all.filter((i) => i.date && i.date >= today && i.date <= u.addDays(today, 7))], ['Later', all.filter((i) => i.date && i.date > u.addDays(today, 7))], ['No deadline', all.filter((i) => !i.date)]];
    const total30 = u.sum(all.filter((i) => i.date && i.date >= today && i.date <= u.addDays(today, 30)), (i) => i.amount);
    if (!all.length) return ui.empty('calendar', 'Nothing coming up', 'Add requirements with deadlines and they will appear here.');
    return '<section class="card"><p>Due in the next 30 days: <strong>' + u.money(total30) + '</strong></p></section>' + groups.filter((g) => g[1].length).map((g) =>
      '<section class="card"><div class="card-head"><h2>' + g[0] + '</h2></div><ul class="tx-list">' + g[1].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')).map((i) =>
        '<li class="tx-row"><span class="tx-icon ' + (g[0] === 'Overdue' ? 'is-out' : 'is-warn') + '">' + PW.icon(i.kind === 'Requirement' ? 'flag' : 'clock', 18) + '</span><div class="tx-main"><strong>' + u.esc(i.title) + '</strong><span class="muted">' + u.esc(i.sub) + (i.date ? ' &middot; ' + u.formatDate(i.date) + ' (' + u.relativeDay(i.date) + ')' : '') + '</span></div><span class="tx-amount">' + (i.amount ? u.money(i.amount) : '') + '</span></li>').join('') + '</ul></section>').join('');
  }

  function compareTab() {
    const reqs = store.state.requirements;
    if (!reqs.length) return ui.empty('chart', 'Nothing to compare yet', 'Add requirements with estimated costs and record what you actually pay.');
    const rows = TYPES.map((t) => { const l = reqs.filter((r) => r.type === t); return { type: t, est: u.sum(l, (r) => r.estimated), act: u.sum(l, (r) => r.actual || 0), n: l.length }; }).filter((r) => r.n);
    const done = reqs.filter((r) => r.status === 'completed');
    const diff = u.round2(u.sum(done, (r) => r.actual || 0) - u.sum(done, (r) => r.estimated));
    const chart = PW.charts.slot((w) => PW.charts.bars(w, rows.map((r) => r.type.replace('Required Materials', 'Materials').replace('Clinical Supplies', 'Supplies')), [{ name: 'Estimated', values: rows.map((r) => r.est), color: PW.charts.palette[2] }, { name: 'Actual', values: rows.map((r) => r.act), color: PW.charts.palette[1] }], { label: 'Estimated versus actual cost by type' }));
    return '<section class="card"><div class="card-head"><h2>Estimated vs actual</h2></div>' + chart + '<p class="muted">' + (done.length ? 'On completed requirements you are ' + (diff > 0 ? '<strong class="text-danger">' + u.money(diff) + ' over</strong> your estimates.' : diff < 0 ? '<strong>' + u.money(-diff) + ' under</strong> your estimates. Nice!' : 'right on your estimates.') : 'Complete a requirement to see how your estimates compare.') + '</p></section>' +
      '<section class="card"><div class="table-wrap"><table class="table"><thead><tr><th>Type</th><th class="num">Estimated</th><th class="num">Actual</th><th class="num">Difference</th></tr></thead><tbody>' +
      rows.map((r) => '<tr><td>' + u.esc(r.type) + '</td><td class="num">' + u.money(r.est) + '</td><td class="num">' + u.money(r.act) + '</td><td class="num">' + u.money(r.act - r.est, { sign: true }) + '</td></tr>').join('') + '</tbody></table></div></section>';
  }

  PW.pages.midwifery = {
    title: 'Midwifery',

    render: function () {
      const reqs = store.state.requirements;
      const est = u.sum(reqs, (r) => r.estimated); const act = u.sum(reqs, (r) => r.actual || 0);
      const needed = u.sum(reqs.filter((r) => r.status !== 'completed'), (r) => Math.max(0, r.estimated - (r.actual || 0)));
      const done = reqs.filter((r) => r.status === 'completed').length;
      const head = ui.pageHeader('Midwifery planner', 'Plan school and clinical costs before they arrive.', '<button class="btn btn-soft" data-add-duty>Log duty expense</button><button class="btn btn-primary" data-add-req>' + PW.icon('plus', 18) + 'Add requirement</button>');
      const stats = '<section class="stat-grid"><article class="stat card"><p class="stat-label">Estimated total</p><p class="stat-value">' + u.money(est) + '</p><p class="stat-sub">' + u.plural(reqs.length, 'requirement') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Paid so far</p><p class="stat-value">' + u.money(act) + '</p><p class="stat-sub">' + (est ? u.pct((act / est) * 100) + ' of estimate' : 'Nothing yet') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Still to pay</p><p class="stat-value">' + u.money(needed) + '</p><p class="stat-sub">On unfinished items</p></article>' +
        '<article class="stat card"><p class="stat-label">Completed</p><p class="stat-value">' + done + '/' + reqs.length + '</p><p class="stat-sub">Requirements ready</p></article></section>';
      const tabs = [['requirements', 'Requirements'], ['duty', 'Clinical duty'], ['upcoming', 'Upcoming'], ['compare', 'Estimated vs actual']];
      const nav = '<div class="tabs" role="tablist">' + tabs.map((t) => '<button role="tab" class="tab' + (tab === t[0] ? ' active' : '') + '" aria-selected="' + (tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
      const content = { requirements: reqTab, duty: dutyTab, upcoming: upcomingTab, compare: compareTab }[tab]();
      return head + stats + nav + '<div class="tab-panel">' + content + '</div>';
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.dataset.tab) { tab = t.dataset.tab; PW.app.refresh(); }
        else if (t.hasAttribute('data-add-req')) reqForm();
        else if (t.hasAttribute('data-add-duty')) dutyForm();
        else if (t.hasAttribute('data-duty-budget')) dutyBudgetForm();
        else if (t.dataset.edit) reqForm(store.find('requirements', t.dataset.edit));
        else if (t.dataset.del) removeReq(t.dataset.del);
        else if (t.dataset.buy) purchaseForm(store.find('requirements', t.dataset.buy));
        else if (t.dataset.done) { store.update('requirements', t.dataset.done, { status: 'completed' }); ui.toast('Marked as completed.'); PW.app.refresh(); }
        else if (t.dataset.editDuty) dutyForm(store.find('expenses', t.dataset.editDuty));
        else if (t.dataset.delDuty) { const e = store.find('expenses', t.dataset.delDuty); ui.confirm({ title: 'Delete duty expense?', message: u.money(e.amount) + ' will be removed from your expenses.', confirmText: 'Delete' }).then((ok) => { if (ok) { store.remove('expenses', e.id); ui.toast('Expense deleted.'); PW.app.refresh(); } }); }
      });
      root.querySelectorAll('[data-rf]').forEach((el) => el.addEventListener('change', () => { reqFilter[el.dataset.rf] = el.value; PW.app.refresh(); }));
    }
  };
})();

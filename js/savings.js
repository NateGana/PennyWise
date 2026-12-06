// Savings goals. Money moved into a goal leaves the available balance once (as a transfer, never as an
// expense); money taken back out returns to the balance.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  function goalForm(existing) {
    const g = existing || {}; const today = u.todayISO();
    ui.modal({
      title: existing ? 'Edit savings goal' : 'New savings goal', submitText: existing ? 'Save changes' : 'Create goal',
      html: '<div class="field"><label for="g-name">Goal name</label><input class="input" id="g-name" name="name" maxlength="50" placeholder="e.g. Emergency Fund" value="' + u.esc(g.name || '') + '"></div>' +
        '<div class="field-row"><div class="field"><label for="g-target">Target amount (' + u.currencySymbol() + ')</label><input class="input" id="g-target" name="target" inputmode="decimal" value="' + (g.target || '') + '" placeholder="0.00"></div>' +
        (existing ? '' : '<div class="field"><label for="g-current">Already saved (optional)</label><input class="input" id="g-current" name="current" inputmode="decimal" placeholder="0.00"><p class="hint">Money you set aside earlier. It won\'t change your available balance.</p></div>') + '</div>' +
        '<div class="field"><label for="g-date">Target date (optional)</label><input class="input" type="date" id="g-date" name="targetDate" value="' + (g.targetDate || '') + '"' + (existing ? '' : ' min="' + today + '"') + '></div>' +
        '<div class="field"><label for="g-desc">Description (optional)</label><textarea class="textarea" id="g-desc" name="description" rows="2" maxlength="200">' + u.esc(g.description || '') + '</textarea></div>',
      onSubmit: function (v, api) {
        const errs = {}; const target = u.parseAmount(v.target);
        const current = existing || v.current === '' ? 0 : u.parseAmount(v.current);
        if (!v.name) errs.name = 'Give your goal a name.';
        if (!(target > 0)) errs.target = 'Enter a target greater than zero.';
        if (isNaN(current)) errs.current = 'Enter a number such as 500, or leave it empty.';
        if (v.targetDate && !u.isValidISO(v.targetDate)) errs.targetDate = 'Pick a valid date.';
        else if (v.targetDate && !existing && v.targetDate < u.todayISO()) errs.targetDate = 'Pick a date that has not passed yet.';
        if (!errs.name && store.state.goals.some((x) => x.name.toLowerCase() === v.name.toLowerCase() && (!existing || x.id !== existing.id))) errs.name = 'You already have a goal with this name.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        if (existing) { store.update('goals', g.id, { name: v.name, target: target, targetDate: v.targetDate, description: v.description }); ui.toast('Goal updated.'); }
        else {
          const goal = store.add('goals', { name: v.name, target: target, targetDate: v.targetDate, description: v.description });
          if (current > 0) store.add('savingsTx', { goalId: goal.id, type: 'deposit', amount: current, date: u.todayISO(), note: 'Starting amount', fromBalance: false });
          ui.toast('Goal created. Nice start!');
        }
        PW.app.refresh();
      }
    });
  }

  function celebrate(goal) {
    ui.sheet('Goal reached!', '<div class="celebrate">' + PW.icon('sparkle', 40) + '<h3>You did it, ' + u.esc(store.state.settings.displayName || 'superstar') + '!</h3><p>You finished saving for <strong>' + u.esc(goal.name) + '</strong>. Every small deposit got you here. Be proud of the discipline it took.</p><button class="btn btn-primary" data-close>Thank you</button></div>', 'modal-sm');
  }

  function moveMoney(goal, mode) {
    const deposit = mode === 'deposit'; const p = C.goalProgress(goal); const today = u.todayISO();
    ui.modal({
      title: (deposit ? 'Add money to ' : 'Withdraw from ') + goal.name, submitText: deposit ? 'Add money' : 'Withdraw',
      intro: deposit ? 'Currently saved: ' + u.money(p.saved) + '. Still needed: ' + u.money(p.remaining) + '.' : 'Available in this goal: ' + u.money(p.saved) + '. Withdrawn money returns to your available balance.',
      html: '<div class="field-row"><div class="field"><label for="m-amount">Amount (' + u.currencySymbol() + ')</label><input class="input" id="m-amount" name="amount" inputmode="decimal" placeholder="0.00"></div>' +
        '<div class="field"><label for="m-date">Date</label><input class="input" type="date" id="m-date" name="date" max="' + today + '" value="' + today + '"></div></div>' +
        '<div class="field"><label for="m-note">Note (optional)</label><input class="input" id="m-note" name="note" maxlength="80"></div>' +
        (deposit ? '<label class="check"><input type="checkbox" name="fromBalance" checked><span>Take this from my available balance</span></label><p class="hint">Untick if this money was already set aside and shouldn\'t reduce your balance.</p>' : ''),
      onSubmit: async function (v, api) {
        const amount = u.parseAmount(v.amount); const errs = {};
        if (!(amount > 0)) errs.amount = 'Enter an amount greater than zero.';
        else if (!deposit && amount > p.saved) errs.amount = 'You only have ' + u.money(p.saved) + ' saved in this goal.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.'; else if (v.date > today) errs.date = 'Use today or an earlier date.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        if (deposit && v.fromBalance && amount > C.balance()) {
          const ok = await ui.confirm({ title: 'More than your balance', message: 'Your available balance is ' + u.money(C.balance()) + '. Saving ' + u.money(amount) + ' will take it below zero. Continue?', confirmText: 'Continue', danger: false });
          if (!ok) return false;
        }
        store.add('savingsTx', { goalId: goal.id, type: mode, amount: amount, date: v.date, note: v.note, fromBalance: deposit ? !!v.fromBalance : true });
        const after = C.goalProgress(goal);
        ui.toast(deposit ? u.money(amount) + ' added to ' + goal.name + '.' : u.money(amount) + ' returned to your balance.');
        PW.app.refresh();
        if (deposit && !p.done && after.done) setTimeout(() => celebrate(goal), 350);
      }
    });
  }

  function history(goal) {
    const txs = store.state.savingsTx.filter((t) => t.goalId === goal.id).sort((a, b) => (a.date < b.date ? 1 : -1));
    const html = txs.length ? '<ul class="tx-list">' + txs.map((t) => '<li class="tx-row"><span class="tx-icon ' + (t.type === 'deposit' ? 'is-save' : 'is-out') + '">' + PW.icon(t.type === 'deposit' ? 'plus' : 'minus', 18) + '</span><div class="tx-main"><strong>' + (t.type === 'deposit' ? 'Added' : 'Withdrawn') + '</strong><span class="muted">' + u.formatDate(t.date) + (t.note ? ' &middot; ' + u.esc(t.note) : '') + (t.fromBalance === false ? ' &middot; not from balance' : '') + '</span></div><span class="tx-amount">' + (t.type === 'deposit' ? '' : '-') + u.money(t.amount) + '</span><button class="icon-btn danger" data-del-tx="' + t.id + '" aria-label="Delete entry">' + PW.icon('trash', 16) + '</button></li>').join('') + '</ul>' : '<p class="muted">No savings activity for this goal yet.</p>';
    ui.sheet('History: ' + goal.name, html, 'modal-wide', (modal, close) => {
      modal.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-del-tx]'); if (!b) return;
        const ok = await ui.confirm({ title: 'Delete this entry?', message: 'This changes your goal total and your available balance.', confirmText: 'Delete' });
        if (!ok) return;
        store.remove('savingsTx', b.dataset.delTx); ui.toast('Entry deleted.'); close(); PW.app.refresh(); history(goal);
      });
    });
  }

  async function removeGoal(goal) {
    const txs = store.state.savingsTx.filter((t) => t.goalId === goal.id);
    const back = u.sum(txs, (t) => (t.type === 'deposit' ? (t.fromBalance === false ? 0 : t.amount) : -t.amount));
    const ok = await ui.confirm({ title: 'Delete "' + goal.name + '"?', message: 'This goal and its history will be removed.' + (back > 0 ? ' The ' + u.money(back) + ' you moved from your balance will return to your available balance.' : ''), confirmText: 'Delete goal' });
    if (!ok) return;
    store.state.savingsTx = store.state.savingsTx.filter((t) => t.goalId !== goal.id);
    store.remove('goals', goal.id); ui.toast('Goal deleted.'); PW.app.refresh();
  }

  function goalCard(g) {
    const p = C.goalProgress(g);
    let pace = '';
    if (!p.done && g.targetDate && u.isValidISO(g.targetDate)) {
      const days = u.diffDays(u.todayISO(), g.targetDate);
      if (days < 0) pace = '<p class="muted small">Target date passed ' + u.formatDate(g.targetDate) + '. You can extend it by editing the goal.</p>';
      else { const months = Math.max(1, Math.ceil(days / 30)); pace = '<p class="muted small">' + u.plural(days, 'day') + ' left. Saving about <strong>' + u.money(p.remaining / months) + '</strong> a month gets you there.</p>'; }
    }
    return '<article class="card goal-card' + (p.done ? ' is-done' : '') + '">' +
      '<div class="goal-top"><div><h3>' + u.esc(g.name) + '</h3>' + (g.description ? '<p class="muted">' + u.esc(g.description) + '</p>' : '') + '</div>' + (p.done ? ui.badge('Completed', 'good') : '<span class="goal-pct">' + u.pct(p.pct) + '</span>') + '</div>' +
      ui.progress(p.pct, 'ok') +
      '<div class="budget-nums"><div><span class="muted">Saved</span><strong>' + u.money(p.saved) + '</strong></div><div><span class="muted">Target</span><strong>' + u.money(g.target) + '</strong></div><div><span class="muted">Still needed</span><strong>' + u.money(p.remaining) + '</strong></div></div>' +
      (p.done ? '<p class="celebrate-line">' + PW.icon('sparkle', 18) + 'Goal reached! You should be really proud of this one.</p>' : pace) +
      '<div class="goal-actions"><button class="btn btn-primary btn-sm" data-add="' + g.id + '">' + PW.icon('plus', 16) + 'Add money</button><button class="btn btn-soft btn-sm" data-with="' + g.id + '">Withdraw</button>' +
      '<button class="icon-btn" data-hist="' + g.id + '" aria-label="History">' + PW.icon('clock', 18) + '</button><button class="icon-btn" data-edit="' + g.id + '" aria-label="Edit">' + PW.icon('edit', 18) + '</button><button class="icon-btn danger" data-del="' + g.id + '" aria-label="Delete">' + PW.icon('trash', 18) + '</button></div></article>';
  }

  // Quick-add from the + menu: pick a goal first.
  function quickContribute() {
    const goals = store.state.goals;
    if (!goals.length) { ui.toast('Create a savings goal first.', 'info'); location.hash = '#/savings'; return; }
    if (goals.length === 1) return moveMoney(goals[0], 'deposit');
    ui.sheet('Save to which goal?', '<ul class="pick-list">' + goals.map((g) => '<li><button class="pick" data-pick="' + g.id + '"><strong>' + u.esc(g.name) + '</strong><span class="muted">' + u.money(C.goalProgress(g).saved) + ' of ' + u.money(g.target) + '</span></button></li>').join('') + '</ul>', 'modal-sm', (modal, close) => {
      modal.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pick]'); if (b) { close(); moveMoney(store.find('goals', b.dataset.pick), 'deposit'); } });
    });
  }

  PW.pages.savings = {
    title: 'Savings', quickContribute: quickContribute,

    render: function () {
      const st = store.state; const goals = st.goals;
      const nowKey = u.monthKey(u.todayISO()); const b = u.monthBounds(nowKey);
      const savedMonth = u.sum(C.savingsTx(b.start, b.end).filter((t) => t.type === 'deposit'), (t) => t.amount);
      const done = goals.filter((g) => C.goalProgress(g).done).length;
      const head = ui.pageHeader('Savings goals', 'Little by little, toward what matters to you.', '<button class="btn btn-primary" data-new>' + PW.icon('plus', 18) + 'New goal</button>');
      const stats = '<section class="stat-grid stat-grid-3"><article class="stat card"><p class="stat-label">Total saved</p><p class="stat-value">' + u.money(C.totalSavings()) + '</p><p class="stat-sub">Across ' + u.plural(goals.length, 'goal') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Added this month</p><p class="stat-value">' + u.money(savedMonth) + '</p><p class="stat-sub">' + u.monthLabel(nowKey) + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Goals completed</p><p class="stat-value">' + done + '</p><p class="stat-sub">of ' + goals.length + '</p></article></section>';
      const body = goals.length ? '<div class="goal-grid">' + goals.map(goalCard).join('') + '</div>' : ui.empty('target', 'No savings goals yet', 'Start with something small, like an emergency fund or your next uniform.', '<button class="btn btn-primary" data-new>' + PW.icon('plus', 18) + 'Create your first goal</button>');

      const recent = st.savingsTx.slice().sort((a, c) => (a.date === c.date ? ((a.createdAt || '') < (c.createdAt || '') ? 1 : -1) : a.date < c.date ? 1 : -1)).slice(0, 8);
      const hist = recent.length ? '<section class="card"><div class="card-head"><h2>Savings history</h2></div><ul class="tx-list">' + recent.map((t) => {
        const g = store.find('goals', t.goalId);
        return '<li class="tx-row"><span class="tx-icon ' + (t.type === 'deposit' ? 'is-save' : 'is-out') + '">' + PW.icon(t.type === 'deposit' ? 'plus' : 'minus', 18) + '</span><div class="tx-main"><strong>' + (t.type === 'deposit' ? 'Added to ' : 'Withdrawn from ') + u.esc(g ? g.name : 'goal') + '</strong><span class="muted">' + u.formatDate(t.date) + (t.note ? ' &middot; ' + u.esc(t.note) : '') + '</span></div><span class="tx-amount">' + (t.type === 'deposit' ? '' : '-') + u.money(t.amount) + '</span></li>';
      }).join('') + '</ul></section>' : '';
      return head + stats + body + hist;
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        const goal = (id) => store.find('goals', id);
        if (t.hasAttribute('data-new')) goalForm();
        else if (t.dataset.add) moveMoney(goal(t.dataset.add), 'deposit');
        else if (t.dataset.with) moveMoney(goal(t.dataset.with), 'withdraw');
        else if (t.dataset.hist) history(goal(t.dataset.hist));
        else if (t.dataset.edit) goalForm(goal(t.dataset.edit));
        else if (t.dataset.del) removeGoal(goal(t.dataset.del));
      });
    }
  };
})();

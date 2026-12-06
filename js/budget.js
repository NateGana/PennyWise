// Monthly budget planner. Budget lines group categories (like envelopes) and each one has a monthly limit.
// I kept the maths in calc.js so the dashboard and the reports use exactly the same numbers.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  function editTotal() {
    const s = store.state.settings;
    ui.modal({
      title: 'Monthly budget', submitText: 'Save budget',
      intro: 'The most you plan to spend in a month. It also sets your daily spending amount.',
      html: '<div class="field"><label for="b-total">Monthly budget (' + u.currencySymbol() + ')</label><input class="input" id="b-total" name="total" inputmode="decimal" value="' + (s.monthlyBudget || '') + '" placeholder="0.00"></div>',
      onSubmit: function (v, api) {
        const val = v.total === '' ? 0 : u.parseAmount(v.total);
        if (isNaN(val)) { api.errors({ total: 'Enter a number such as 4500.' }); return false; }
        s.monthlyBudget = val; store.save(); ui.toast('Budget updated.'); PW.app.refresh();
      }
    });
  }

  function editLine(existing) {
    const b = existing || { name: '', limit: '', categoryIds: [] };
    const takenElsewhere = {};
    store.state.budgets.forEach((o) => { if (!existing || o.id !== existing.id) o.categoryIds.forEach((id) => { takenElsewhere[id] = o.name; }); });
    const groups = store.GROUPS.filter((g) => g.id !== 'savings').map((g) => {
      const cats = store.state.categories.filter((c) => c.group === g.id);
      if (!cats.length) return '';
      return '<fieldset class="check-group"><legend>' + u.esc(g.name) + '</legend>' + cats.map((c) =>
        '<label class="check"><input type="checkbox" name="cat_' + u.esc(c.id) + '"' + (b.categoryIds.includes(c.id) ? ' checked' : '') + '><span>' + u.esc(c.name) + (takenElsewhere[c.id] ? ' <em class="muted">(now in ' + u.esc(takenElsewhere[c.id]) + ')</em>' : '') + '</span></label>').join('') + '</fieldset>';
    }).join('');
    ui.modal({
      title: existing ? 'Edit budget line' : 'Add budget line', submitText: existing ? 'Save changes' : 'Add line', className: 'modal-wide',
      html: '<div class="field-row"><div class="field"><label for="bl-name">Name</label><input class="input" id="bl-name" name="name" maxlength="40" value="' + u.esc(b.name) + '" placeholder="e.g. Food & water"></div>' +
        '<div class="field"><label for="bl-limit">Monthly limit (' + u.currencySymbol() + ')</label><input class="input" id="bl-limit" name="limit" inputmode="decimal" value="' + (b.limit || '') + '" placeholder="0.00"></div></div>' +
        '<p class="hint">Choose which categories count toward this line. A category can only belong to one line.</p>' + groups,
      onSubmit: function (v, api) {
        const errs = {}; const limit = v.limit === '' ? 0 : u.parseAmount(v.limit);
        if (!v.name) errs.name = 'Give this line a name.';
        if (isNaN(limit)) errs.limit = 'Enter a number such as 1500.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const ids = store.state.categories.filter((c) => v['cat_' + c.id]).map((c) => c.id);
        // A category moved into this line leaves the line it was in before.
        store.state.budgets.forEach((o) => { if (!existing || o.id !== existing.id) o.categoryIds = o.categoryIds.filter((id) => !ids.includes(id)); });
        if (existing) { existing.name = v.name; existing.limit = limit; existing.categoryIds = ids; store.save(); }
        else store.add('budgets', { id: u.uid('b'), name: v.name, limit: limit, categoryIds: ids });
        ui.toast('Budget line saved.'); PW.app.refresh();
      }
    });
  }

  async function removeLine(id) {
    const b = store.find('budgets', id); if (!b) return;
    const ok = await ui.confirm({ title: 'Delete budget line?', message: '"' + u.esc(b.name) + '" will be removed. Your expenses are not affected, they just won\'t count toward this line.', confirmText: 'Delete' });
    if (!ok) return;
    store.remove('budgets', id); ui.toast('Budget line deleted.'); PW.app.refresh();
  }

  function lineCard(r) {
    const b = r.budget; const names = b.categoryIds.map((id) => store.categoryName(id));
    const chips = names.slice(0, 3).map((n) => '<span class="chip">' + u.esc(n) + '</span>').join('') + (names.length > 3 ? '<span class="chip">+' + (names.length - 3) + ' more</span>' : '');
    const state = r.status;
    return '<article class="card budget-card is-' + state + '">' +
      '<div class="budget-top"><h3>' + u.esc(b.name) + '</h3><div class="row-actions"><button class="icon-btn" data-edit-line="' + b.id + '" aria-label="Edit ' + u.esc(b.name) + '">' + PW.icon('edit', 18) + '</button><button class="icon-btn danger" data-del-line="' + b.id + '" aria-label="Delete ' + u.esc(b.name) + '">' + PW.icon('trash', 18) + '</button></div></div>' +
      '<div class="chips">' + (chips || '<span class="muted">No categories yet</span>') + '</div>' +
      (b.limit > 0 ? ui.progress(r.pct, state) : '<div class="progress"></div>') +
      '<div class="budget-nums"><div><span class="muted">Spent</span><strong>' + u.money(r.spent) + '</strong></div><div><span class="muted">Limit</span><strong>' + (b.limit > 0 ? u.money(b.limit) : '<button class="link-btn" data-edit-line="' + b.id + '">Set limit</button>') + '</strong></div>' +
      '<div><span class="muted">' + (r.remaining < 0 ? 'Over by' : 'Left') + '</span><strong class="' + (r.remaining < 0 && b.limit > 0 ? 'text-danger' : '') + '">' + (b.limit > 0 ? u.money(Math.abs(r.remaining)) : '—') + '</strong></div></div>' +
      '<p class="budget-state is-' + state + '"><span class="dot"></span>' + (b.limit > 0 ? u.pct(r.pct) + ' used &middot; ' : '') + ui.statusText[state] + '</p></article>';
  }

  PW.pages.budget = {
    title: 'Budget',

    render: function () {
      const key = PW.app.month; const s = store.state.settings;
      const usage = C.monthlyBudgetUsage(key); const env = C.envelopeUsage(key); const daily = C.dailyAllowance(key);
      const planned = env.totalLimit;
      const head = ui.pageHeader('Budget planner', 'Decide where your money goes each month.', ui.monthSwitcher(key));

      const warnings = env.rows.filter((r) => r.status === 'over' || r.status === 'warn').map((r) =>
        '<li class="tip tip-warn">' + PW.icon('alert', 18) + '<span><strong>' + u.esc(r.budget.name) + '</strong> ' + (r.status === 'over' ? 'is ' + u.money(-r.remaining) + ' over its limit. You can still record expenses; consider moving budget from another line.' : 'has used ' + u.pct(r.pct) + ' of its limit, with ' + u.money(r.remaining) + ' left.') + '</span></li>').join('');

      const overall = '<section class="card overall"><div class="card-head"><h2>Monthly budget</h2><button class="btn btn-soft" data-edit-total>' + PW.icon('edit', 16) + (s.monthlyBudget > 0 ? 'Edit' : 'Set budget') + '</button></div>' +
        (usage.budget > 0
          ? '<div class="budget-figures">' + PW.pages.dashboard.fig('Budget', u.money(usage.budget)) + PW.pages.dashboard.fig('Spent', u.money(usage.spent)) + PW.pages.dashboard.fig(usage.remaining < 0 ? 'Over by' : 'Remaining', u.money(Math.abs(usage.remaining)), usage.remaining < 0 ? 'text-danger' : '') + PW.pages.dashboard.fig('Per day', daily.days > 0 ? u.money(daily.amount) : '—') + '</div>' + ui.progress(usage.pct, usage.status) +
            '<p class="progress-note"><strong>' + u.pct(usage.pct) + '</strong> used &middot; ' + ui.statusText[usage.status] + '</p>' +
            '<p class="muted">Budget lines add up to <strong>' + u.money(planned) + '</strong>' + (planned < usage.budget ? ', leaving ' + u.money(usage.budget - planned) + ' unplanned.' : planned > usage.budget ? ', which is ' + u.money(planned - usage.budget) + ' more than your monthly budget.' : ', matching your monthly budget.') + '</p>'
          : '<p class="muted">Set the most you plan to spend this month. Then give each budget line below its own limit.</p>') + '</section>';

      const lines = env.rows.length ? '<div class="budget-grid">' + env.rows.map(lineCard).join('') + '</div>' : ui.empty('pie', 'No budget lines', 'Add a line to start planning categories like Food or Transportation.');
      const loose = env.unassigned.spent > 0 ? '<section class="card"><div class="card-head"><h2>Not in any budget line</h2></div><p class="muted">These expenses are not assigned to a line, so they have no limit: ' + env.unassigned.categories.map((c) => u.esc(c.name) + ' (' + u.money(c.value) + ')').join(', ') + '.</p></section>' : '';

      return head + (warnings ? '<ul class="tip-list banner-list">' + warnings + '</ul>' : '') + overall +
        '<div class="section-head"><h2>Budget lines</h2><button class="btn btn-primary" data-add-line>' + PW.icon('plus', 18) + 'Add line</button></div>' + lines + loose +
        '<p class="muted small">Limits repeat every month. Change them any time and the colours update straight away: green is within budget, orange is approaching, red is over.</p>';
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-edit-total')) editTotal();
        else if (t.hasAttribute('data-add-line')) editLine();
        else if (t.dataset.editLine) editLine(store.find('budgets', t.dataset.editLine));
        else if (t.dataset.delLine) removeLine(t.dataset.delLine);
      });
    }
  };
})();

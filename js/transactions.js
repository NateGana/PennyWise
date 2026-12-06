// Expense tracker: add, edit, delete, search and filter. Expenses in the Savings categories are saved
// as savings contributions instead, so they never get counted as spending AND as a balance deduction.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  const filters = { q: '', cat: '', type: '', method: '', period: 'month', from: '', to: '', sort: 'newest' };
  let shown = 40;

  function inPeriod() {
    if (filters.period === 'all') return [null, null];
    if (filters.period === 'custom') return [filters.from || null, filters.to || null];
    const b = u.monthBounds(PW.app.month); return [b.start, b.end];
  }
  function filtered() {
    const [from, to] = inPeriod();
    const q = filters.q.toLowerCase();
    let list = C.expenses(from, to).filter((e) => {
      if (filters.cat && e.categoryId !== filters.cat) return false;
      if (filters.type && (e.type || 'need') !== filters.type) return false;
      if (filters.method && e.method !== filters.method) return false;
      if (q && !(e.name + ' ' + (e.notes || '') + ' ' + store.categoryName(e.categoryId)).toLowerCase().includes(q)) return false;
      return true;
    });
    const sorters = {
      newest: (a, b) => (a.date === b.date ? ((a.createdAt || '') < (b.createdAt || '') ? 1 : -1) : a.date < b.date ? 1 : -1),
      oldest: (a, b) => (a.date < b.date ? -1 : 1),
      highest: (a, b) => b.amount - a.amount,
      lowest: (a, b) => a.amount - b.amount
    };
    return list.sort(sorters[filters.sort]);
  }

  // Keep a linked school requirement's "actual cost" in step when its expense changes or is deleted.
  function adjustRequirement(reqId, delta) {
    const r = reqId && store.find('requirements', reqId);
    if (!r) return;
    const actual = Math.max(0, u.round2((r.actual || 0) + delta));
    const status = actual <= 0 ? 'not_purchased' : (r.status === 'completed' && actual >= r.estimated ? 'completed' : 'partial');
    store.update('requirements', r.id, { actual: actual, status: status });
  }

  function goalOptionsHtml(selected) {
    return ui.options(store.state.goals.map((g) => ({ value: g.id, label: g.name })), selected);
  }

  function openForm(existing, preset) {
    const e = existing || {};
    const p = preset || {};
    const editing = !!existing;
    const today = u.todayISO();
    const catId = e.categoryId || p.categoryId || 'food';
    const type = e.type || (store.categoryById(catId) || {}).defaultType || 'need';
    const html =
      '<div class="field"><label for="f-name">What did you spend on?</label><input class="input" id="f-name" name="name" maxlength="80" placeholder="e.g. Lunch at the canteen" value="' + u.esc(e.name || p.name || '') + '"></div>' +
      '<div class="field-row">' +
      '<div class="field"><label for="f-amount">Amount (' + u.currencySymbol() + ')</label><input class="input" id="f-amount" name="amount" inputmode="decimal" placeholder="0.00" value="' + (e.amount != null ? e.amount : '') + '"></div>' +
      '<div class="field"><label for="f-date">Date</label><input class="input" type="date" id="f-date" name="date" max="' + today + '" value="' + (e.date || p.date || today) + '"></div></div>' +
      '<div class="field"><label for="f-cat">Category</label><select class="select" id="f-cat" name="categoryId">' + ui.categoryOptions(catId, { includeSavings: !editing }) + '</select></div>' +
      '<div class="field" id="goal-field" hidden><label for="f-goal">Save to which goal?</label><select class="select" id="f-goal" name="goalId">' + goalOptionsHtml('') + '</select><p class="hint">Savings are moved out of your available balance and into this goal, not counted as spending.</p></div>' +
      '<div class="field" id="type-field"><label>Is it a need or a want?</label><div class="seg">' +
      '<label><input type="radio" name="type" value="need"' + (type === 'need' ? ' checked' : '') + '><span>Need</span></label>' +
      '<label><input type="radio" name="type" value="want"' + (type === 'want' ? ' checked' : '') + '><span>Want</span></label></div></div>' +
      '<div class="field"><label for="f-method">Paid with</label><select class="select" id="f-method" name="method">' + ui.options(store.METHODS, e.method || 'Cash') + '</select></div>' +
      '<div class="field"><label for="f-notes">Notes (optional)</label><textarea class="textarea" id="f-notes" name="notes" rows="2" maxlength="300">' + u.esc(e.notes || '') + '</textarea></div>';

    ui.modal({
      title: editing ? 'Edit expense' : 'Add expense', html: html, submitText: editing ? 'Save changes' : 'Add expense',
      onOpen: function (form) {
        const sync = () => {
          const cat = store.categoryById(form.elements.categoryId.value);
          const isSavings = cat && cat.group === 'savings';
          form.querySelector('#goal-field').hidden = !isSavings;
          form.querySelector('#type-field').hidden = !!isSavings;
          form.elements.name.placeholder = isSavings ? 'Optional note' : 'e.g. Lunch at the canteen';
        };
        form.elements.categoryId.addEventListener('change', () => {
          const cat = store.categoryById(form.elements.categoryId.value);
          if (cat && cat.group !== 'savings') { const r = form.querySelector('input[name=type][value=' + (cat.defaultType || 'need') + ']'); if (r) r.checked = true; }
          sync();
        });
        sync();
      },
      onSubmit: async function (v, api) {
        const errs = {};
        const cat = store.categoryById(v.categoryId);
        const isSavings = cat && cat.group === 'savings';
        const amount = u.parseAmount(v.amount);
        if (!isSavings && !v.name) errs.name = 'Give this expense a short name.';
        if (!(amount > 0)) errs.amount = 'Enter an amount greater than zero, like 150 or 89.50.';
        else if (amount > 1e7) errs.amount = 'That amount is too large. Please check it.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.';
        else if (v.date > u.todayISO()) errs.date = 'Expenses can only be recorded for today or earlier.';
        if (!cat) errs.categoryId = 'Choose a category.';
        if (isSavings && !store.state.goals.length) errs.categoryId = 'Create a savings goal first, then you can save to it.';
        if (Object.keys(errs).length) { api.errors(errs); return false; }

        if (isSavings) {
          const goal = store.find('goals', v.goalId);
          if (!goal) { api.errors({ goalId: 'Pick a goal to save to.' }); return false; }
          store.add('savingsTx', { goalId: goal.id, type: 'deposit', amount: amount, date: v.date, note: v.name || 'Saved from expenses form', fromBalance: true });
          ui.toast(u.money(amount) + ' saved to ' + goal.name + '.');
          PW.app.refresh(); return true;
        }

        const record = { name: v.name, amount: amount, categoryId: v.categoryId, date: v.date, method: v.method, type: v.type === 'want' ? 'want' : 'need', notes: v.notes };
        if (!editing) {
          const dup = store.state.expenses.find((x) => x.name.toLowerCase() === record.name.toLowerCase() && x.amount === amount && x.date === v.date && x.categoryId === v.categoryId);
          if (dup) {
            const ok = await ui.confirm({ title: 'This looks like a duplicate', message: 'You already recorded "' + u.esc(dup.name) + '" for ' + u.money(amount) + ' on this date. Save it again anyway?', confirmText: 'Save anyway', danger: false });
            if (!ok) return false;
          }
          const saved = store.add('expenses', record);
          ui.toast('Expense added.');
          const alert = store.state.settings.notifications.budgetAlerts ? C.budgetAlertFor(saved) : null;
          if (alert) setTimeout(() => ui.toast(alert, 'warn'), 400);
        } else {
          if (e.reqId) adjustRequirement(e.reqId, amount - e.amount);
          store.update('expenses', e.id, record);
          ui.toast('Expense updated.');
        }
        PW.app.refresh();
      }
    });
  }

  async function remove(id) {
    const e = store.find('expenses', id); if (!e) return;
    const ok = await ui.confirm({ title: 'Delete this expense?', message: '"' + u.esc(e.name) + '" for ' + u.money(e.amount) + ' will be removed and your balance will update.', confirmText: 'Delete' });
    if (!ok) return;
    if (e.reqId) adjustRequirement(e.reqId, -e.amount);
    store.remove('expenses', id);
    ui.toast('Expense deleted.'); PW.app.refresh();
  }

  function row(e) {
    const cat = store.categoryName(e.categoryId);
    return '<li class="exp-row"><div class="exp-main"><strong>' + u.esc(e.name) + '</strong>' +
      '<span class="muted">' + u.esc(cat) + ' &middot; ' + u.formatDate(e.date) + ' &middot; ' + u.esc(e.method || 'Cash') + '</span>' +
      (e.notes ? '<span class="exp-notes">' + u.esc(e.notes) + '</span>' : '') + '</div>' +
      '<div class="exp-side">' + ui.badge(e.type === 'want' ? 'Want' : 'Need', e.type === 'want' ? 'want' : 'need') + (e.sample ? ui.badge('Sample', 'neutral') : '') + '</div>' +
      '<strong class="tx-amount is-out">-' + u.money(e.amount) + '</strong>' +
      '<div class="row-actions"><button class="icon-btn" data-edit="' + e.id + '" aria-label="Edit ' + u.esc(e.name) + '">' + PW.icon('edit', 18) + '</button>' +
      '<button class="icon-btn danger" data-del="' + e.id + '" aria-label="Delete ' + u.esc(e.name) + '">' + PW.icon('trash', 18) + '</button></div></li>';
  }

  PW.pages.expenses = {
    title: 'Expenses', openForm: openForm,

    render: function () {
      const key = PW.app.month;
      const list = filtered();
      const total = C.sumAmount(list);
      const nw = C.needWant(list);
      const cats = C.categoryTotals(list);
      const [from, to] = inPeriod();
      const days = filters.period === 'month' ? new Date().getDate() : 0;
      const b = u.monthBounds(key);
      const dayCount = filters.period === 'month' ? (key === u.monthKey(u.todayISO()) ? Number(u.todayISO().slice(8)) : b.days) : 0;
      const hasAny = store.state.expenses.length > 0;

      const head = ui.pageHeader('Expenses', 'Everything you spend, in one place.', '<button class="btn btn-primary" data-add>' + PW.icon('plus', 18) + 'Add expense</button>');
      const stats = '<section class="stat-grid stat-grid-3">' +
        '<article class="stat card"><p class="stat-label">Total spent</p><p class="stat-value">' + u.money(total) + '</p><p class="stat-sub">' + u.plural(list.length, 'transaction') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Needs vs wants</p><p class="stat-value stat-small">' + u.money(nw.need) + ' / ' + u.money(nw.want) + '</p><p class="stat-sub">Needs / wants</p></article>' +
        '<article class="stat card"><p class="stat-label">' + (dayCount ? 'Average per day' : 'Biggest category') + '</p><p class="stat-value stat-small">' + (dayCount ? u.money(total / dayCount) : (cats[0] ? u.esc(cats[0].name) : '—')) + '</p><p class="stat-sub">' + (dayCount ? 'Over ' + u.plural(dayCount, 'day') : (cats[0] ? u.money(cats[0].value) : '')) + '</p></article></section>';

      const periodSel = '<select class="select" data-f="period" aria-label="Period"><option value="month"' + (filters.period === 'month' ? ' selected' : '') + '>' + u.esc(u.monthLabel(key)) + '</option><option value="all"' + (filters.period === 'all' ? ' selected' : '') + '>All time</option><option value="custom"' + (filters.period === 'custom' ? ' selected' : '') + '>Custom range</option></select>';
      const bar = '<div class="filters card">' +
        '<div class="search">' + PW.icon('search', 18) + '<input class="input" type="search" data-f="q" placeholder="Search expenses" value="' + u.esc(filters.q) + '" aria-label="Search expenses"></div>' +
        periodSel +
        (filters.period === 'custom' ? '<input class="input" type="date" data-f="from" value="' + filters.from + '" aria-label="From date"><input class="input" type="date" data-f="to" value="' + filters.to + '" aria-label="To date">' : '') +
        '<select class="select" data-f="cat" aria-label="Category"><option value="">All categories</option>' + ui.categoryOptions(filters.cat) + '</select>' +
        '<select class="select" data-f="type" aria-label="Need or want">' + ui.options([{ value: '', label: 'Needs & wants' }, { value: 'need', label: 'Needs only' }, { value: 'want', label: 'Wants only' }], filters.type) + '</select>' +
        '<select class="select" data-f="method" aria-label="Payment method"><option value="">Any payment method</option>' + ui.options(store.METHODS, filters.method) + '</select>' +
        '<select class="select" data-f="sort" aria-label="Sort">' + ui.options([{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'highest', label: 'Highest amount' }, { value: 'lowest', label: 'Lowest amount' }], filters.sort) + '</select>' +
        '<button class="btn btn-ghost" data-clear>Clear filters</button></div>';

      let body;
      if (!hasAny) body = ui.empty('receipt', 'No expenses yet', 'Record what you spend and PennyWise will do the counting for you.', '<button class="btn btn-primary" data-add>' + PW.icon('plus', 18) + 'Add your first expense</button>');
      else if (!list.length) body = ui.empty('search', 'Nothing matches these filters', 'Try a different month, or clear the filters.', '<button class="btn btn-soft" data-clear>Clear filters</button>');
      else body = '<ul class="exp-list">' + list.slice(0, shown).map(row).join('') + '</ul>' + (list.length > shown ? '<button class="btn btn-soft btn-block" data-more>Show more (' + (list.length - shown) + ' left)</button>' : '');

      const catCard = cats.length ? '<section class="card"><div class="card-head"><h2>Category totals</h2></div><ul class="cat-bars">' + cats.map((c) =>
        '<li><div class="cat-bars-top"><span>' + u.esc(c.name) + '</span><strong>' + u.money(c.value) + '</strong></div>' + ui.progress((c.value / total) * 100, 'ok') + '</li>').join('') + '</ul></section>' : '';

      return head + stats + bar + '<div class="split"><section class="card">' + body + '</section>' + catCard + '</div>';
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-add')) openForm();
        else if (t.dataset.edit) openForm(store.find('expenses', t.dataset.edit));
        else if (t.dataset.del) remove(t.dataset.del);
        else if (t.hasAttribute('data-more')) { shown += 40; PW.app.refresh(); }
        else if (t.hasAttribute('data-clear')) { Object.assign(filters, { q: '', cat: '', type: '', method: '', period: 'month', from: '', to: '', sort: 'newest' }); PW.app.refresh(); }
      });
      root.querySelectorAll('[data-f]').forEach((el) => {
        const apply = () => {
          filters[el.dataset.f] = el.value; shown = 40;
          const pos = el.selectionStart;
          PW.app.refresh();
          if (el.dataset.f === 'q') { const again = document.querySelector('[data-f=q]'); again.focus(); try { again.setSelectionRange(pos, pos); } catch (e2) { /* ignore */ } }
        };
        el.addEventListener(el.dataset.f === 'q' ? 'input' : 'change', el.dataset.f === 'q' ? u.debounce(apply, 250) : apply);
      });
    }
  };
})();

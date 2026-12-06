// Allowance tracker: money coming in from parents, scholarships, part-time work and so on.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;
  const filters = { period: 'all', from: '', to: '', source: '' };

  function range() {
    const today = u.todayISO(); const nowKey = u.monthKey(today);
    if (filters.period === 'month') { const b = u.monthBounds(nowKey); return [b.start, b.end]; }
    if (filters.period === 'last') { const b = u.monthBounds(u.shiftMonth(nowKey, -1)); return [b.start, b.end]; }
    if (filters.period === 'custom') return [filters.from || null, filters.to || null];
    return [null, null];
  }

  function openForm(existing, preset) {
    const a = existing || {}; const p = preset || {}; const today = u.todayISO();
    const freqDefault = a.frequency || p.frequency || store.state.settings.allowanceFrequency || 'monthly';
    const html =
      '<div class="field"><label for="a-source">Source</label><select class="select" id="a-source" name="source">' + ui.options(store.SOURCES, a.source || p.source || store.SOURCES[0]) + '</select></div>' +
      '<div class="field-row"><div class="field"><label for="a-amount">Amount (' + u.currencySymbol() + ')</label><input class="input" id="a-amount" name="amount" inputmode="decimal" placeholder="0.00" value="' + (a.amount != null ? a.amount : (p.amount || '')) + '"></div>' +
      '<div class="field"><label for="a-date">Date received</label><input class="input" type="date" id="a-date" name="date" max="' + today + '" value="' + (a.date || today) + '"></div></div>' +
      '<div class="field"><label for="a-freq">How often do you receive this?</label><select class="select" id="a-freq" name="frequency">' + ui.options(Object.keys(store.FREQUENCIES).map((k) => ({ value: k, label: store.FREQUENCIES[k] })), freqDefault) + '</select></div>' +
      '<div class="field"><label for="a-notes">Notes (optional)</label><textarea class="textarea" id="a-notes" name="notes" rows="2" maxlength="300">' + u.esc(a.notes || '') + '</textarea></div>';
    ui.modal({
      title: existing ? 'Edit allowance' : 'Add allowance', html: html, submitText: existing ? 'Save changes' : 'Add allowance',
      onSubmit: function (v, api) {
        const errs = {}; const amount = u.parseAmount(v.amount);
        if (!(amount > 0)) errs.amount = 'Enter an amount greater than zero.';
        else if (amount > 1e7) errs.amount = 'That amount is too large. Please check it.';
        if (!u.isValidISO(v.date)) errs.date = 'Pick a valid date.';
        else if (v.date > u.todayISO()) errs.date = 'Record money once you have received it (today or earlier).';
        if (Object.keys(errs).length) { api.errors(errs); return false; }
        const rec = { source: v.source, amount: amount, date: v.date, frequency: v.frequency, notes: v.notes };
        if (existing) { store.update('allowances', a.id, rec); ui.toast('Allowance updated.'); }
        else { store.add('allowances', rec); ui.toast(u.money(amount) + ' added to your balance.'); }
        PW.app.refresh();
      }
    });
  }

  async function remove(id) {
    const a = store.find('allowances', id); if (!a) return;
    const ok = await ui.confirm({ title: 'Delete this allowance?', message: u.money(a.amount) + ' from ' + u.esc(a.source) + ' on ' + u.formatDate(a.date) + ' will be removed from your balance.', confirmText: 'Delete' });
    if (!ok) return;
    store.remove('allowances', id); ui.toast('Allowance deleted.'); PW.app.refresh();
  }

  PW.pages.allowance = {
    title: 'Allowance', openForm: openForm,

    render: function () {
      const [from, to] = range();
      const list = C.allowances(from, to).filter((a) => !filters.source || a.source === filters.source).sort((a, b) => (a.date < b.date ? 1 : -1));
      const nowKey = u.monthKey(u.todayISO());
      const monthTotal = C.monthIncome(nowKey);
      const allTotal = C.sumAmount(store.state.allowances);
      const next = C.nextAllowance();
      const bySource = {};
      list.forEach((a) => { bySource[a.source] = (bySource[a.source] || 0) + a.amount; });
      const sourceRows = Object.keys(bySource).sort((a, b) => bySource[b] - bySource[a]);
      const listTotal = C.sumAmount(list);

      const head = ui.pageHeader('Allowance', 'Money you receive, and when to expect more.', '<button class="btn btn-primary" data-add>' + PW.icon('plus', 18) + 'Add allowance</button>');
      const stats = '<section class="stat-grid stat-grid-3">' +
        '<article class="stat card"><p class="stat-label">Received this month</p><p class="stat-value">' + u.money(monthTotal) + '</p><p class="stat-sub">' + u.monthLabel(nowKey) + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Received all time</p><p class="stat-value">' + u.money(allTotal) + '</p><p class="stat-sub">' + u.plural(store.state.allowances.length, 'entry', 'entries') + '</p></article>' +
        '<article class="stat card"><p class="stat-label">Next expected</p><p class="stat-value stat-small">' + (next ? u.formatDate(next.date) : 'Not set yet') + '</p><p class="stat-sub">' + (next ? (next.overdue ? 'Already due. ' : u.relativeDay(next.date) + '. ') + '<a href="#" data-record-next>Record it</a>' : 'Add a repeating allowance to see this') + '</p></article></section>';

      const bar = '<div class="filters card">' +
        '<select class="select" data-f="period" aria-label="Period">' + ui.options([{ value: 'all', label: 'All time' }, { value: 'month', label: 'This month' }, { value: 'last', label: 'Last month' }, { value: 'custom', label: 'Custom range' }], filters.period) + '</select>' +
        (filters.period === 'custom' ? '<input class="input" type="date" data-f="from" value="' + filters.from + '" aria-label="From date"><input class="input" type="date" data-f="to" value="' + filters.to + '" aria-label="To date">' : '') +
        '<select class="select" data-f="source" aria-label="Source"><option value="">All sources</option>' + ui.options(store.SOURCES, filters.source) + '</select></div>';

      let body;
      if (!store.state.allowances.length) body = ui.empty('wallet', 'No allowance recorded yet', 'Add the money you receive so PennyWise can work out your balance and daily budget.', '<button class="btn btn-primary" data-add>' + PW.icon('plus', 18) + 'Add allowance</button>');
      else if (!list.length) body = ui.empty('search', 'No allowance in this period', 'Try another date range or source.');
      else body = '<ul class="exp-list">' + list.map((a) =>
        '<li class="exp-row"><div class="exp-main"><strong>' + u.esc(a.source) + '</strong><span class="muted">' + u.formatDate(a.date) + ' &middot; ' + u.esc(store.FREQUENCIES[a.frequency] || 'One-time') + '</span>' + (a.notes ? '<span class="exp-notes">' + u.esc(a.notes) + '</span>' : '') + '</div>' +
        '<div class="exp-side">' + (a.sample ? ui.badge('Sample', 'neutral') : '') + '</div><strong class="tx-amount is-in">' + u.money(a.amount, { sign: true }) + '</strong>' +
        '<div class="row-actions"><button class="icon-btn" data-edit="' + a.id + '" aria-label="Edit">' + PW.icon('edit', 18) + '</button><button class="icon-btn danger" data-del="' + a.id + '" aria-label="Delete">' + PW.icon('trash', 18) + '</button></div></li>').join('') + '</ul>';

      const side = sourceRows.length ? '<section class="card"><div class="card-head"><h2>By source</h2></div><ul class="cat-bars">' + sourceRows.map((s) =>
        '<li><div class="cat-bars-top"><span>' + u.esc(s) + '</span><strong>' + u.money(bySource[s]) + '</strong></div>' + ui.progress((bySource[s] / listTotal) * 100, 'ok') + '</li>').join('') + '</ul>' +
        '<p class="muted card-foot">Total in this view: <strong>' + u.money(listTotal) + '</strong></p></section>' : '';
      return head + stats + bar + '<div class="split"><section class="card">' + body + '</section>' + side + '</div>';
    },

    bind: function (root) {
      root.addEventListener('click', (ev) => {
        const link = ev.target.closest('[data-record-next]');
        if (link) { ev.preventDefault(); const n = C.nextAllowance(); openForm(null, { source: n.source, amount: n.amount, frequency: n.frequency }); return; }
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-add')) openForm();
        else if (t.dataset.edit) openForm(store.find('allowances', t.dataset.edit));
        else if (t.dataset.del) remove(t.dataset.del);
      });
      root.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => { filters[el.dataset.f] = el.value; PW.app.refresh(); }));
    }
  };
})();

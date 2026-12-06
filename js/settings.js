// Settings: profile, money defaults, appearance, categories, and data backup / reset.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc; const ui = PW.ui; const store = PW.store;

  function section(title, sub, body) {
    return '<section class="card settings-card"><div class="card-head"><div><h2>' + title + '</h2>' + (sub ? '<p class="muted">' + sub + '</p>' : '') + '</div></div>' + body + '</section>';
  }
  const toggle = (name, label, hint, on) => '<label class="switch-row"><span><strong>' + label + '</strong><span class="muted">' + hint + '</span></span><input type="checkbox" class="switch" data-notify="' + name + '"' + (on ? ' checked' : '') + '></label>';

  function categoryForm(existing) {
    const c = existing || {};
    ui.modal({
      title: existing ? 'Edit category' : 'New category', submitText: existing ? 'Save changes' : 'Add category',
      html: '<div class="field"><label for="c-name">Category name</label><input class="input" id="c-name" name="name" maxlength="40" value="' + u.esc(c.name || '') + '" placeholder="e.g. Bible study materials"></div>' +
        '<div class="field"><label for="c-group">Group</label><select class="select" id="c-group" name="group">' + ui.options(store.GROUPS.filter((g) => g.id !== 'savings').map((g) => ({ value: g.id, label: g.name })), c.group || 'personal') + '</select></div>' +
        '<div class="field"><label>Usually a…</label><div class="seg"><label><input type="radio" name="defaultType" value="need"' + (c.defaultType !== 'want' ? ' checked' : '') + '><span>Need</span></label><label><input type="radio" name="defaultType" value="want"' + (c.defaultType === 'want' ? ' checked' : '') + '><span>Want</span></label></div></div>',
      onSubmit: function (v, api) {
        if (!v.name) { api.errors({ name: 'Give this category a name.' }); return false; }
        if (store.state.categories.some((x) => x.name.toLowerCase() === v.name.toLowerCase() && (!existing || x.id !== existing.id))) { api.errors({ name: 'A category with this name already exists.' }); return false; }
        if (existing) { existing.name = v.name; existing.group = v.group; existing.defaultType = v.defaultType; store.save(); }
        else {
          const cat = { id: u.uid('cat'), name: v.name, group: v.group, defaultType: v.defaultType, custom: true };
          store.state.categories.push(cat);
          // New personal, school or midwifery categories join the matching budget line so they are tracked right away.
          const line = { personal: 'b-personal', education: 'b-school', midwifery: 'b-clinical' }[v.group];
          const env = line && store.find('budgets', line); if (env) env.categoryIds.push(cat.id);
          store.save();
        }
        ui.toast('Category saved.'); PW.app.refresh();
      }
    });
  }

  async function deleteCategory(id) {
    const c = store.categoryById(id); if (!c) return;
    const used = store.state.expenses.filter((e) => e.categoryId === id).length;
    const ok = await ui.confirm({ title: 'Delete "' + c.name + '"?', message: used ? u.plural(used, 'expense') + ' use this category. They will be moved to "Other Personal Expenses".' : 'This category isn\'t used by any expense.', confirmText: 'Delete category' });
    if (!ok) return;
    store.state.expenses.forEach((e) => { if (e.categoryId === id) e.categoryId = 'other-personal'; });
    store.state.budgets.forEach((b) => { b.categoryIds = b.categoryIds.filter((x) => x !== id); });
    store.state.categories = store.state.categories.filter((x) => x.id !== id);
    store.save(); ui.toast('Category deleted.'); PW.app.refresh();
  }

  function backupName() { return 'pennywise-backup-' + u.todayISO() + '.json'; }

  function importFlow(file) {
    const reader = new FileReader();
    reader.onerror = () => ui.toast('That file could not be read.', 'error');
    reader.onload = async () => {
      const res = store.parseBackup(String(reader.result));
      if (!res.ok) { ui.toast(res.error, 'error'); return; }
      const s = res.state;
      const ok = await ui.confirm({ title: 'Restore this backup?', message: 'This will replace everything currently in PennyWise with the backup: ' + u.plural(s.expenses.length, 'expense') + ', ' + u.plural(s.allowances.length, 'allowance') + ' and ' + u.plural(s.goals.length, 'savings goal') + '.' + (res.dropped ? ' ' + u.plural(res.dropped, 'damaged record') + ' will be skipped.' : ''), confirmText: 'Restore backup' });
      if (!ok) return;
      store.replaceAll(s); PW.app.applyTheme(); ui.toast('Backup restored.'); PW.app.refresh();
    };
    reader.readAsText(file);
  }

  function csvAll() {
    const rows = [['Date', 'Type', 'Description', 'Category', 'Amount', 'Payment method', 'Need or want', 'Notes']];
    const st = store.state; const lines = [];
    st.allowances.forEach((a) => lines.push([a.date, 'Allowance', a.source, '', a.amount, '', '', a.notes || '']));
    st.expenses.forEach((e) => lines.push([e.date, 'Expense', e.name, store.categoryName(e.categoryId), e.amount, e.method || '', e.type || 'need', e.notes || '']));
    st.savingsTx.forEach((t) => { const g = store.find('goals', t.goalId); lines.push([t.date, t.type === 'deposit' ? 'Savings deposit' : 'Savings withdrawal', g ? g.name : 'Goal', 'Savings', t.amount, '', '', t.note || '']); });
    lines.sort((a, b) => (a[0] < b[0] ? -1 : 1)); rows.push.apply(rows, lines);
    u.download('pennywise-transactions-' + u.todayISO() + '.csv', '\ufeff' + rows.map((r) => r.map(u.csvCell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    ui.toast('Transactions exported as CSV.');
  }

  PW.pages.settings = {
    title: 'Settings',

    render: function () {
      const s = store.state.settings;
      const profile = section('Profile', 'How PennyWise greets you.',
        '<form data-form="profile"><div class="field-row"><div class="field"><label for="s-name">Display name</label><input class="input" id="s-name" name="displayName" maxlength="30" placeholder="e.g. Maria" value="' + u.esc(s.displayName) + '"></div>' +
        '<div class="field"><label for="s-prog">Program</label><input class="input" id="s-prog" name="program" maxlength="60" value="' + u.esc(s.program) + '"></div></div>' +
        '<div class="field-row"><div class="field"><label for="s-school">School (optional)</label><input class="input" id="s-school" name="school" maxlength="80" value="' + u.esc(s.school) + '"></div>' +
        '<div class="field"><label for="s-year">Year level (optional)</label><input class="input" id="s-year" name="yearLevel" maxlength="20" placeholder="e.g. 2nd year" value="' + u.esc(s.yearLevel) + '"></div></div>' +
        '<button class="btn btn-primary" type="submit">Save profile</button></form>');

      const money = section('Money', 'Defaults used across the app.',
        '<form data-form="money"><div class="field-row"><div class="field"><label for="s-start">Starting balance (' + u.currencySymbol() + ')</label><input class="input" id="s-start" name="startingBalance" inputmode="decimal" value="' + s.startingBalance + '"><p class="hint">Money you already had when you began using PennyWise.</p></div>' +
        '<div class="field"><label for="s-budget">Default monthly budget (' + u.currencySymbol() + ')</label><input class="input" id="s-budget" name="monthlyBudget" inputmode="decimal" value="' + (s.monthlyBudget || '') + '"></div></div>' +
        '<div class="field-row"><div class="field"><label for="s-freq">How often do you get allowance?</label><select class="select" id="s-freq" name="allowanceFrequency">' + ui.options(Object.keys(store.FREQUENCIES).map((k) => ({ value: k, label: store.FREQUENCIES[k] })), s.allowanceFrequency) + '</select></div>' +
        '<div class="field"><label for="s-cur">Currency display</label><select class="select" id="s-cur" name="currency">' + ui.options(Object.keys(u.CURRENCIES).map((k) => ({ value: k, label: u.CURRENCIES[k].name })), s.currency) + '</select></div></div>' +
        '<button class="btn btn-primary" type="submit">Save money settings</button></form>');

      const look = section('Appearance', null, '<div class="seg"><label><input type="radio" name="theme" value="light"' + (s.theme === 'light' ? ' checked' : '') + '><span>' + PW.icon('sun', 16) + ' Light</span></label><label><input type="radio" name="theme" value="dark"' + (s.theme === 'dark' ? ' checked' : '') + '><span>' + PW.icon('moon', 16) + ' Dark</span></label></div>');

      const notes = section('Notifications', 'Reminders appear inside PennyWise. Nothing is sent outside the app.',
        toggle('budgetAlerts', 'Budget alerts', 'Warn me when a budget line is getting close to its limit.', s.notifications.budgetAlerts) +
        toggle('deadlineReminders', 'Deadline reminders', 'Show school payments that are due soon.', s.notifications.deadlineReminders) +
        toggle('allowanceReminders', 'Allowance reminders', 'Remind me when my next allowance is expected.', s.notifications.allowanceReminders));

      const catGroups = store.GROUPS.map((g) => {
        const cats = store.state.categories.filter((c) => c.group === g.id);
        return '<div class="cat-group"><h3>' + g.name + '</h3><div class="chips">' + cats.map((c) => c.custom
          ? '<span class="chip chip-custom">' + u.esc(c.name) + '<button class="chip-btn" data-edit-cat="' + c.id + '" aria-label="Edit ' + u.esc(c.name) + '">' + PW.icon('edit', 13) + '</button><button class="chip-btn" data-del-cat="' + c.id + '" aria-label="Delete ' + u.esc(c.name) + '">' + PW.icon('x', 13) + '</button></span>'
          : '<span class="chip">' + u.esc(c.name) + '</span>').join('') + '</div></div>';
      }).join('');
      const cats = section('Expense categories', 'Built-in categories stay. You can add your own.', catGroups + '<button class="btn btn-soft" data-add-cat>' + PW.icon('plus', 16) + 'Add category</button>');

      const data = section('Your data', 'Back up your records or start over.',
        '<div class="data-actions"><button class="btn btn-soft" data-export-json>' + PW.icon('download', 16) + 'Export all data (JSON)</button>' +
        '<button class="btn btn-soft" data-export-csv>' + PW.icon('download', 16) + 'Export transactions (CSV)</button>' +
        '<button class="btn btn-soft" data-import>' + PW.icon('upload', 16) + 'Import backup</button><input type="file" id="import-file" accept="application/json,.json" hidden></div>' +
        (store.state.meta.hasSample ? '<div class="banner banner-info">' + PW.icon('info', 20) + '<span>You are still using the sample data.</span><button class="btn btn-soft btn-sm" data-remove-sample>Remove sample data</button></div>' : '') +
        '<div class="danger-zone"><div><strong>Reset PennyWise</strong><p class="muted">Deletes every record and setting stored in this browser.</p></div><button class="btn btn-danger" data-reset>Reset everything</button></div>');

      const privacy = '<section class="card privacy">' + PW.icon('shield', 22) + '<div><h2>Privacy</h2><p>Your data stays in this browser on this device. PennyWise has no account, no server and no cloud copy. It is not encrypted, so avoid using it on a shared computer, and never enter bank passwords or card numbers. Clearing your browser data erases it, so export a backup now and then.</p></div></section>';

      return ui.pageHeader('Settings', 'Make PennyWise yours.') + '<div class="settings-grid">' + profile + money + look + notes + cats + data + privacy + '</div>';
    },

    bind: function (root) {
      const s = store.state.settings;
      root.querySelector('[data-form=profile]').addEventListener('submit', (ev) => {
        ev.preventDefault(); const f = ev.target.elements;
        ['displayName', 'program', 'school', 'yearLevel'].forEach((k) => { s[k] = f[k].value.trim(); });
        store.save(); ui.toast('Profile saved.'); PW.app.refresh();
      });
      root.querySelector('[data-form=money]').addEventListener('submit', (ev) => {
        ev.preventDefault(); const f = ev.target.elements;
        const start = f.startingBalance.value.trim() === '' ? 0 : Number(f.startingBalance.value.replace(/[,\s₱]/g, ''));
        const budget = f.monthlyBudget.value.trim() === '' ? 0 : u.parseAmount(f.monthlyBudget.value);
        if (!isFinite(start) || Math.abs(start) > 1e8) { ui.toast('Starting balance must be a number.', 'error'); return; }
        if (isNaN(budget)) { ui.toast('Monthly budget must be a positive number.', 'error'); return; }
        s.startingBalance = u.round2(start); s.monthlyBudget = budget; s.allowanceFrequency = f.allowanceFrequency.value; s.currency = f.currency.value;
        store.save(); ui.toast('Money settings saved.'); PW.app.refresh();
      });
      root.querySelectorAll('input[name=theme]').forEach((r) => r.addEventListener('change', () => { s.theme = r.value; store.save(); PW.app.applyTheme(); }));
      root.querySelectorAll('[data-notify]').forEach((c) => c.addEventListener('change', () => { s.notifications[c.dataset.notify] = c.checked; store.save(); ui.toast('Preference saved.', 'info'); }));

      const file = root.querySelector('#import-file');
      file.addEventListener('change', () => { if (file.files[0]) importFlow(file.files[0]); file.value = ''; });
      root.addEventListener('click', async (ev) => {
        const t = ev.target.closest('button'); if (!t) return;
        if (t.hasAttribute('data-add-cat')) categoryForm();
        else if (t.dataset.editCat) categoryForm(store.categoryById(t.dataset.editCat));
        else if (t.dataset.delCat) deleteCategory(t.dataset.delCat);
        else if (t.hasAttribute('data-export-json')) { u.download(backupName(), store.exportJSON(), 'application/json'); ui.toast('Backup downloaded.'); }
        else if (t.hasAttribute('data-export-csv')) csvAll();
        else if (t.hasAttribute('data-import')) file.click();
        else if (t.hasAttribute('data-remove-sample')) {
          const ok = await ui.confirm({ title: 'Remove sample data?', message: 'The example allowance, expenses, goals and requirements will be deleted. Anything you added yourself stays.', confirmText: 'Remove sample data' });
          if (ok) { PW.sample.remove(); ui.toast('Sample data removed.'); PW.app.refresh(); }
        } else if (t.hasAttribute('data-reset')) {
          const ok = await ui.confirm({ title: 'Reset everything?', message: 'This permanently deletes all your allowance, expenses, budgets, savings and settings from this browser. Export a backup first if you might want them back.', confirmText: 'Reset everything', requireText: 'RESET' });
          if (ok) { store.reset(); PW.app.applyTheme(); PW.app.month = u.monthKey(u.todayISO()); ui.toast('PennyWise has been reset.', 'info'); PW.app.refresh(); PW.app.maybeOnboard(); }
        }
      });
    }
  };
})();

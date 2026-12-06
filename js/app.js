// App shell: navigation, routing, theme, first-run welcome, and the quick-add menu.
(function () {
  'use strict';
  const u = PW.util; const ui = PW.ui; const store = PW.store;

  const NAV = [
    ['dashboard', 'Dashboard', 'home'], ['allowance', 'Allowance', 'wallet'], ['expenses', 'Expenses', 'receipt'],
    ['budget', 'Budget', 'pie'], ['savings', 'Savings', 'target'], ['midwifery', 'Midwifery', 'heart'],
    ['calendar', 'Calendar', 'calendar'], ['reports', 'Reports', 'chart'], ['settings', 'Settings', 'sliders']
  ];
  const app = { month: u.monthKey(u.todayISO()), route: 'dashboard' };

  app.applyTheme = function () {
    const dark = store.state.settings.theme === 'dark';
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    const btn = document.getElementById('theme-btn');
    if (btn) { btn.innerHTML = PW.icon(dark ? 'sun' : 'moon', 20); btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode'); }
    const meta = document.querySelector('meta[name=theme-color]'); if (meta) meta.content = dark ? '#16201A' : '#F8F7F0';
  };

  function currentRoute() {
    const r = (location.hash || '').replace(/^#\/?/, '').split('?')[0];
    return PW.pages[r] ? r : 'dashboard';
  }

  app.refresh = function () {
    const view = document.getElementById('view'); const page = PW.pages[app.route];
    if (!view || !page) return;
    const y = window.scrollY;
    PW.charts.reset();
    // Replace the node so listeners from the previous render never pile up.
    const fresh = view.cloneNode(false);
    try {
      fresh.innerHTML = page.render();
    } catch (e) {
      console.error(e);
      fresh.innerHTML = '<section class="card">' + ui.empty('alert', 'Something went wrong showing this page', 'Your data is safe. Try reloading, or export a backup from Settings.') + '</section>';
    }
    view.replaceWith(fresh);
    try { if (page.bind) page.bind(fresh); } catch (e) { console.error(e); }
    PW.charts.paint(fresh);
    document.title = page.title + ' · PennyWise';
    highlightNav();
    window.scrollTo(0, y);
  };

  function highlightNav() {
    document.querySelectorAll('[data-nav]').forEach((a) => {
      const on = a.dataset.nav === app.route;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const moreBtn = document.getElementById('more-btn');
    if (moreBtn) moreBtn.classList.toggle('active', ['allowance', 'midwifery', 'calendar', 'reports', 'settings'].includes(app.route));
  }

  function onRoute() {
    app.route = currentRoute();
    app.refresh();
    window.scrollTo(0, 0);
    const view = document.getElementById('view'); if (view) view.focus({ preventScroll: true });
  }

  function buildNav() {
    document.getElementById('sidebar-nav').innerHTML = NAV.map((n) => '<a class="nav-link" data-nav="' + n[0] + '" href="#/' + n[0] + '">' + PW.icon(n[2], 20) + '<span>' + n[1] + '</span></a>').join('');
    const bottom = [['dashboard', 'Home', 'home'], ['expenses', 'Expenses', 'receipt']];
    const bottom2 = [['savings', 'Savings', 'target']];
    const link = (n) => '<a class="bn-link" data-nav="' + n[0] + '" href="#/' + n[0] + '">' + PW.icon(n[2], 22) + '<span>' + n[1] + '</span></a>';
    document.getElementById('bottom-nav').innerHTML = bottom.map(link).join('') +
      '<button class="bn-add" id="quick-add" aria-label="Quick add">' + PW.icon('plus', 26) + '</button>' + bottom2.map(link).join('') +
      '<button class="bn-link" id="more-btn">' + PW.icon('dots', 22) + '<span>More</span></button>';
  }

  function openMore() {
    const items = NAV.filter((n) => ['allowance', 'midwifery', 'calendar', 'reports', 'budget', 'settings'].includes(n[0]));
    ui.sheet('More', '<ul class="more-list">' + items.map((n) => '<li><a class="more-item" href="#/' + n[0] + '" data-close>' + PW.icon(n[2], 22) + '<span>' + n[1] + '</span></a></li>').join('') + '</ul>', 'sheet');
  }

  function openQuickAdd() {
    const m = ui.sheet('Add something', '<ul class="more-list">' +
      '<li><button class="more-item" data-q="expense">' + PW.icon('receipt', 22) + '<span>Expense</span></button></li>' +
      '<li><button class="more-item" data-q="allowance">' + PW.icon('wallet', 22) + '<span>Allowance</span></button></li>' +
      '<li><button class="more-item" data-q="saving">' + PW.icon('piggy', 22) + '<span>Save to a goal</span></button></li></ul>', 'sheet');
    m.modal.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-q]'); if (!b) return;
      m.close();
      setTimeout(() => {
        if (b.dataset.q === 'expense') PW.pages.expenses.openForm();
        else if (b.dataset.q === 'allowance') PW.pages.allowance.openForm();
        else PW.pages.savings.quickContribute();
      }, 120);
    });
  }

  // First visit: ask for a name and whether to start with example data.
  app.maybeOnboard = function () {
    if (store.state.meta.onboarded) return;
    ui.modal({
      title: 'Welcome to PennyWise', submitText: 'Get started', noFocus: false, locked: true,
      intro: 'Your Money, Your Goals, Your Future. Let\'s set up in a few seconds.',
      html: '<div class="field"><label for="w-name">What should we call you?</label><input class="input" id="w-name" name="name" maxlength="30" placeholder="e.g. Maria"></div>' +
        '<div class="field"><label>How would you like to begin?</label><div class="choice-list">' +
        '<label class="choice"><input type="radio" name="start" value="sample" checked><span><strong>Show me around with sample data</strong><span class="muted">Example allowance, expenses and goals. You can remove them in one click.</span></span></label>' +
        '<label class="choice"><input type="radio" name="start" value="clean"><span><strong>Start with a clean account</strong><span class="muted">Begin with your own numbers.</span></span></label></div></div>' +
        '<p class="hint">' + 'Everything is saved only in this browser on this device.' + '</p>',
      onSubmit: function (v) {
        store.state.settings.displayName = v.name || '';
        store.state.meta.onboarded = true;
        if (v.start === 'sample') PW.sample.apply(); else store.save();
        ui.toast('You are all set' + (v.name ? ', ' + v.name : '') + '!');
        app.refresh();
      }
    });
  };

  function init() {
    store.load();
    app.applyTheme();
    buildNav();
    document.getElementById('privacy-note').textContent = 'Your data stays in this browser. It isn\'t encrypted or backed up online.';

    document.addEventListener('click', (ev) => {
      const shift = ev.target.closest('[data-month-shift]');
      if (shift) { app.month = u.shiftMonth(app.month, Number(shift.dataset.monthShift)); app.refresh(); return; }
      if (ev.target.closest('#theme-btn')) { store.state.settings.theme = store.state.settings.theme === 'dark' ? 'light' : 'dark'; store.save(); app.applyTheme(); if (app.route === 'settings') app.refresh(); return; }
      if (ev.target.closest('#more-btn')) openMore();
      if (ev.target.closest('#quick-add')) openQuickAdd();
      if (ev.target.closest('#top-add-expense')) PW.pages.expenses.openForm();
      if (ev.target.closest('#top-add-allowance')) PW.pages.allowance.openForm();
    });
    window.addEventListener('hashchange', onRoute);
    window.addEventListener('resize', u.debounce(() => PW.charts.paint(document.getElementById('view')), 150));

    document.getElementById('app').hidden = false;
    onRoute();
    const splash = document.getElementById('splash');
    if (splash) { splash.classList.add('hide'); setTimeout(() => splash.remove(), 400); }
    if (store.loadNotice) ui.toast(store.loadNotice, 'warn');
    if (!store.persistent) ui.toast('Your browser is blocking storage, so changes will be lost when you close this tab.', 'warn');
    app.maybeOnboard();
  }

  PW.app = app;
  document.addEventListener('DOMContentLoaded', init);
})();

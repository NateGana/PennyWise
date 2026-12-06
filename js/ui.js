// Shared interface pieces: toasts, modals, confirmation dialogs and a few small HTML builders.
(function () {
  'use strict';
  const u = PW.util;
  const ui = {};

  // ---- toasts ----
  ui.toast = function (message, type) {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast toast-' + (type || 'success');
    const icon = type === 'error' ? 'alert' : type === 'warn' ? 'alert' : type === 'info' ? 'info' : 'check';
    el.innerHTML = PW.icon(icon, 18) + '<span>' + u.esc(message) + '</span>';
    root.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    const life = type === 'error' || type === 'warn' ? 6000 : 3200;
    setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, life);
  };

  // ---- modal ----
  let openCount = 0;
  function mount(html, className) {
    const root = document.getElementById('modal-root');
    const back = document.createElement('div');
    back.className = 'modal-backdrop';
    back.innerHTML = '<div class="modal ' + (className || '') + '" role="dialog" aria-modal="true">' + html + '</div>';
    const previous = document.activeElement;
    root.appendChild(back);
    openCount++;
    document.body.classList.add('modal-open');
    requestAnimationFrame(() => back.classList.add('show'));
    function close() {
      back.classList.remove('show');
      setTimeout(() => { back.remove(); }, 180);
      openCount = Math.max(0, openCount - 1);
      if (!openCount) document.body.classList.remove('modal-open');
      document.removeEventListener('keydown', onKey);
      if (previous && previous.focus) { try { previous.focus(); } catch (e) { /* element gone */ } }
    }
    function onKey(ev) { if (ev.key === 'Escape' && back === root.lastElementChild) close(); }
    document.addEventListener('keydown', onKey);
    back.addEventListener('mousedown', (ev) => { if (ev.target === back && !back.dataset.locked) close(); });
    back.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
    return { el: back, modal: back.firstElementChild, close: close };
  }

  // A form in a modal. onSubmit(values, api) can return false to keep it open (after api.errors({...})).
  ui.modal = function (cfg) {
    const html =
      '<form class="modal-form" novalidate>' +
      '<div class="modal-head"><h2>' + u.esc(cfg.title) + '</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + PW.icon('x', 20) + '</button></div>' +
      (cfg.intro ? '<p class="modal-intro">' + cfg.intro + '</p>' : '') +
      '<div class="modal-body">' + cfg.html + '</div>' +
      (cfg.noFooter ? '' : '<div class="modal-foot"><button type="button" class="btn btn-ghost" data-close>' + u.esc(cfg.cancelText || 'Cancel') + '</button>' +
        '<button type="submit" class="btn ' + (cfg.danger ? 'btn-danger' : 'btn-primary') + '">' + u.esc(cfg.submitText || 'Save') + '</button></div>') +
      '</form>';
    const m = mount(html, cfg.className);
    const form = m.modal.querySelector('form');
    if (cfg.locked) m.el.dataset.locked = '1';

    const api = {
      close: m.close, form: form,
      errors: function (map) {
        form.querySelectorAll('.field-error').forEach((e) => e.remove());
        form.querySelectorAll('.has-error').forEach((e) => e.classList.remove('has-error'));
        let first = null;
        Object.keys(map || {}).forEach((name) => {
          const input = form.elements[name];
          const target = input && (input.length && !input.tagName ? input[0] : input);
          const wrap = target ? target.closest('.field') : null;
          const err = document.createElement('p'); err.className = 'field-error'; err.textContent = map[name];
          if (wrap) { wrap.classList.add('has-error'); wrap.appendChild(err); if (!first) first = target; }
          else form.querySelector('.modal-body').prepend(err);
        });
        if (first && first.focus) first.focus();
      }
    };
    form.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      api.errors({});
      const values = {};
      new FormData(form).forEach((v, k) => { values[k] = typeof v === 'string' ? v.trim() : v; });
      form.querySelectorAll('input[type=checkbox]').forEach((c) => { values[c.name] = c.checked; });
      const submit = form.querySelector('[type=submit]');
      if (submit) submit.disabled = true;
      let result;
      try { result = await cfg.onSubmit(values, api); } catch (e) { console.error(e); ui.toast('Something went wrong while saving. Please try again.', 'error'); result = false; }
      if (submit) submit.disabled = false;
      if (result !== false) m.close();
    });
    if (cfg.onOpen) cfg.onOpen(form, api);
    const firstInput = form.querySelector('input:not([type=hidden]):not([type=radio]):not([type=checkbox]), select, textarea');
    if (firstInput && !cfg.noFocus) setTimeout(() => firstInput.focus(), 60);
    return api;
  };

  // Plain content modal / bottom sheet with no form.
  ui.sheet = function (title, html, className, onOpen) {
    const m = mount('<div class="modal-head"><h2>' + u.esc(title) + '</h2><button type="button" class="icon-btn" data-close aria-label="Close">' + PW.icon('x', 20) + '</button></div><div class="modal-body">' + html + '</div>', className || 'sheet');
    if (onOpen) onOpen(m.modal, m.close);
    return m;
  };

  // Confirmation before anything destructive. Resolves true/false.
  ui.confirm = function (cfg) {
    return new Promise((resolve) => {
      let answered = false;
      const need = cfg.requireText ? '<div class="field"><label for="confirm-text">Type <strong>' + u.esc(cfg.requireText) + '</strong> to confirm</label><input id="confirm-text" class="input" autocomplete="off"></div>' : '';
      const m = mount(
        '<div class="modal-head"><h2>' + u.esc(cfg.title || 'Are you sure?') + '</h2></div>' +
        '<div class="modal-body"><p>' + (cfg.message || '') + '</p>' + need + '</div>' +
        '<div class="modal-foot"><button type="button" class="btn btn-ghost" data-act="no">' + u.esc(cfg.cancelText || 'Cancel') + '</button>' +
        '<button type="button" class="btn ' + (cfg.danger === false ? 'btn-primary' : 'btn-danger') + '" data-act="yes"' + (cfg.requireText ? ' disabled' : '') + '>' + u.esc(cfg.confirmText || 'Confirm') + '</button></div>', 'modal-sm');
      const yes = m.modal.querySelector('[data-act=yes]');
      const input = m.modal.querySelector('#confirm-text');
      if (input) input.addEventListener('input', () => { yes.disabled = input.value.trim() !== cfg.requireText; });
      const done = (v) => { if (answered) return; answered = true; m.close(); resolve(v); };
      yes.addEventListener('click', () => done(true));
      m.modal.querySelector('[data-act=no]').addEventListener('click', () => done(false));
      // Closing with Esc or by clicking outside counts as "no".
      new MutationObserver(() => { if (!document.body.contains(m.el)) done(false); }).observe(document.getElementById('modal-root'), { childList: true });
      (input || m.modal.querySelector('[data-act=no]')).focus();
    });
  };

  // ---- small HTML builders ----
  ui.options = function (list, selected) {
    return list.map((o) => {
      const v = typeof o === 'string' ? o : o.value; const l = typeof o === 'string' ? o : o.label;
      return '<option value="' + u.esc(v) + '"' + (String(v) === String(selected) ? ' selected' : '') + '>' + u.esc(l) + '</option>';
    }).join('');
  };
  // Categories grouped by section for select menus.
  ui.categoryOptions = function (selected, opts) {
    opts = opts || {};
    return PW.store.GROUPS.filter((g) => opts.includeSavings || g.id !== 'savings').map((g) => {
      const cats = PW.store.state.categories.filter((c) => c.group === g.id);
      return cats.length ? '<optgroup label="' + u.esc(g.name) + '">' + ui.options(cats.map((c) => ({ value: c.id, label: c.name })), selected) + '</optgroup>' : '';
    }).join('');
  };
  ui.progress = function (pct, status) {
    return '<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(u.clamp(pct, 0, 100)) + '"><div class="progress-fill is-' + (status || 'ok') + '" style="width:' + u.clamp(pct, 0, 100).toFixed(1) + '%"></div></div>';
  };
  ui.empty = function (icon, title, text, actionHtml) {
    return '<div class="empty"><div class="empty-icon">' + PW.icon(icon, 28) + '</div><h3>' + u.esc(title) + '</h3><p>' + u.esc(text) + '</p>' + (actionHtml || '') + '</div>';
  };
  ui.badge = function (text, kind) { return '<span class="badge badge-' + (kind || 'neutral') + '">' + u.esc(text) + '</span>'; };
  ui.pageHeader = function (title, sub, actions) {
    return '<header class="page-head"><div><h1>' + u.esc(title) + '</h1>' + (sub ? '<p class="page-sub">' + u.esc(sub) + '</p>' : '') + '</div>' + (actions ? '<div class="page-actions">' + actions + '</div>' : '') + '</header>';
  };
  ui.monthSwitcher = function (key) {
    return '<div class="month-switch"><button class="icon-btn" data-month-shift="-1" aria-label="Previous month">' + PW.icon('chevL', 18) + '</button>' +
      '<span class="month-label">' + u.esc(u.monthLabel(key)) + '</span>' +
      '<button class="icon-btn" data-month-shift="1" aria-label="Next month">' + PW.icon('chevR', 18) + '</button></div>';
  };
  ui.statusText = { ok: 'Within budget', warn: 'Approaching limit', over: 'Over budget', none: 'No limit set' };

  PW.ui = ui;
})();

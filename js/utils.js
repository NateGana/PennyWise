// Shared helpers: dates, money formatting, escaping. Nothing here touches the DOM or storage state.
(function () {
  'use strict';
  window.PW = window.PW || {};
  PW.pages = PW.pages || {};

  const CURRENCIES = {
    PHP: { symbol: '₱', name: 'Philippine Peso (₱)' },
    USD: { symbol: '$', name: 'US Dollar ($)' },
    EUR: { symbol: '€', name: 'Euro (€)' },
    GBP: { symbol: '£', name: 'British Pound (£)' },
    JPY: { symbol: '¥', name: 'Japanese Yen (¥)' }
  };

  const pad = (n) => String(n).padStart(2, '0');
  const u = {};

  u.CURRENCIES = CURRENCIES;
  u.pad = pad;
  u.uid = (prefix) => (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  u.toISO = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  u.todayISO = () => u.toISO(new Date());

  // Strict yyyy-mm-dd check that also rejects things like 2026-02-31.
  u.isValidISO = (s) => {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    if (y < 2000 || y > 2100) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  };
  u.parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  u.addDays = (iso, n) => { const d = u.parseISO(iso); d.setDate(d.getDate() + n); return u.toISO(d); };
  u.addMonths = (iso, n) => {
    const d = u.parseISO(iso); const day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + n);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(day, last));
    return u.toISO(d);
  };
  u.diffDays = (a, b) => Math.round((u.parseISO(b) - u.parseISO(a)) / 86400000);
  u.monthKey = (iso) => iso.slice(0, 7);
  u.monthBounds = (key) => {
    const [y, m] = key.split('-').map(Number);
    const days = new Date(y, m, 0).getDate();
    return { start: key + '-01', end: key + '-' + pad(days), days: days, year: y, month: m };
  };
  u.shiftMonth = (key, n) => { const d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
  u.monthLabel = (key) => u.parseISO(key + '-01').toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });
  u.formatDate = (iso, style) => {
    if (!u.isValidISO(iso)) return '';
    const d = u.parseISO(iso);
    if (style === 'long') return d.toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
    if (style === 'day') return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
    return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  };
  // Weeks start on Monday for the weekly reports.
  u.startOfWeek = (iso) => { const d = u.parseISO(iso); const off = (d.getDay() + 6) % 7; d.setDate(d.getDate() - off); return u.toISO(d); };
  u.relativeDay = (iso) => {
    const n = u.diffDays(u.todayISO(), iso);
    if (n === 0) return 'today';
    if (n === 1) return 'tomorrow';
    if (n === -1) return 'yesterday';
    if (n > 1) return 'in ' + n + ' days';
    return Math.abs(n) + ' days ago';
  };

  u.round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  u.sum = (list, fn) => u.round2(list.reduce((a, x) => a + (fn ? fn(x) : x), 0));
  u.clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  u.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Accepts "1,250.50", "₱ 300", "45" and returns a number, or NaN when it isn't a clean amount.
  u.parseAmount = (v) => {
    const cleaned = String(v == null ? '' : v).replace(/[₱$€£¥,\s]/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return NaN;
    return Number(cleaned);
  };

  u.currencySymbol = () => {
    const code = (PW.store && PW.store.state && PW.store.state.settings.currency) || 'PHP';
    return (CURRENCIES[code] || CURRENCIES.PHP).symbol;
  };
  u.money = (n, opts) => {
    const v = u.round2(Number(n) || 0);
    const abs = Math.abs(v).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const text = u.currencySymbol() + abs;
    if (v < 0) return '-' + text;
    return opts && opts.sign && v > 0 ? '+' + text : text;
  };
  u.pct = (n) => Math.round(n) + '%';
  u.plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));

  u.debounce = (fn, ms) => { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => fn.apply(null, a), ms); }; };

  // Safe CSV cell: wrap in quotes, double inner quotes, and neutralise spreadsheet formulas.
  u.csvCell = (v) => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  u.download = (filename, text, mime) => {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  PW.util = u;
})();

// Everything the app remembers lives in one object saved to localStorage.
// Records are validated on the way in so a bad import or a half-written save can't break the pages.
(function () {
  'use strict';
  const u = PW.util;
  const KEY = 'pennywise.data.v1';

  const GROUPS = [
    { id: 'daily', name: 'Daily needs' },
    { id: 'education', name: 'Education' },
    { id: 'midwifery', name: 'Midwifery' },
    { id: 'personal', name: 'Personal' },
    { id: 'savings', name: 'Savings' }
  ];

  // [id, name, group, default type]
  const CATEGORY_ROWS = [
    ['food', 'Food', 'daily', 'need'], ['snacks', 'Snacks', 'daily', 'want'], ['drinking-water', 'Drinking Water', 'daily', 'need'],
    ['transportation', 'Transportation', 'daily', 'need'], ['personal-care', 'Personal Care', 'daily', 'need'],
    ['laundry', 'Laundry', 'daily', 'need'], ['mobile-data', 'Mobile Load / Data', 'daily', 'need'],
    ['school-supplies', 'School Supplies', 'education', 'need'], ['printing', 'Printing / Photocopy', 'education', 'need'],
    ['books', 'Books / Learning Materials', 'education', 'need'], ['school-projects', 'School Projects', 'education', 'need'],
    ['tuition', 'Tuition / School Fees', 'education', 'need'], ['other-academic', 'Other Academic Expenses', 'education', 'need'],
    ['clinical-supplies', 'Clinical Duty Supplies', 'midwifery', 'need'], ['medical-instruments', 'Medical Instruments', 'midwifery', 'need'],
    ['uniform', 'Uniform / Scrubs', 'midwifery', 'need'], ['duty-transport', 'Duty Transportation', 'midwifery', 'need'],
    ['clinical-requirements', 'Clinical Requirements', 'midwifery', 'need'], ['medical-learning', 'Medical Learning Materials', 'midwifery', 'need'],
    ['lab-fees', 'Laboratory Fees', 'midwifery', 'need'], ['midwifery-other', 'Other Midwifery Expenses', 'midwifery', 'need'],
    ['clothing', 'Clothing', 'personal', 'want'], ['entertainment', 'Entertainment', 'personal', 'want'],
    ['social', 'Social Activities', 'personal', 'want'], ['personal-shopping', 'Personal Shopping', 'personal', 'want'],
    ['other-personal', 'Other Personal Expenses', 'personal', 'want'],
    ['emergency-savings', 'Emergency Savings', 'savings', 'need'], ['personal-savings', 'Personal Savings', 'savings', 'need']
  ];
  const DEFAULT_CATEGORIES = CATEGORY_ROWS.map((r) => ({ id: r[0], name: r[1], group: r[2], defaultType: r[3], custom: false }));

  // Budget lines group several categories together, like envelopes. Limits start at zero until she sets them.
  const DEFAULT_BUDGETS = [
    { id: 'b-food', name: 'Food & water', limit: 0, categoryIds: ['food', 'snacks', 'drinking-water'] },
    { id: 'b-transport', name: 'Transportation', limit: 0, categoryIds: ['transportation', 'duty-transport'] },
    { id: 'b-school', name: 'School expenses', limit: 0, categoryIds: ['school-supplies', 'printing', 'books', 'school-projects', 'tuition', 'other-academic'] },
    { id: 'b-clinical', name: 'Midwifery & clinical', limit: 0, categoryIds: ['clinical-supplies', 'medical-instruments', 'uniform', 'clinical-requirements', 'medical-learning', 'lab-fees', 'midwifery-other'] },
    { id: 'b-care', name: 'Personal care', limit: 0, categoryIds: ['personal-care', 'laundry'] },
    { id: 'b-data', name: 'Mobile load / data', limit: 0, categoryIds: ['mobile-data'] },
    { id: 'b-personal', name: 'Personal spending', limit: 0, categoryIds: ['clothing', 'entertainment', 'social', 'personal-shopping', 'other-personal'] }
  ];

  const METHODS = ['Cash', 'GCash', 'Maya', 'Debit card', 'Bank transfer', 'Other'];
  const SOURCES = ['Weekly allowance', 'Monthly allowance', "Parents' support", 'Scholarship allowance', 'Part-time income', 'Other income'];
  const FREQUENCIES = { once: 'One-time', weekly: 'Weekly', biweekly: 'Every 2 weeks', semimonthly: 'Twice a month', monthly: 'Monthly' };

  const clone = (x) => JSON.parse(JSON.stringify(x));

  function defaultState() {
    return {
      version: 1,
      createdAt: new Date().toISOString(),
      settings: {
        displayName: '', program: 'Midwifery', school: '', yearLevel: '',
        startingBalance: 0, allowanceFrequency: 'monthly', monthlyBudget: 0, dutyBudget: 0,
        currency: 'PHP', theme: 'light',
        notifications: { budgetAlerts: true, deadlineReminders: true, allowanceReminders: true }
      },
      categories: clone(DEFAULT_CATEGORIES),
      budgets: clone(DEFAULT_BUDGETS),
      allowances: [], expenses: [], goals: [], savingsTx: [], requirements: [], reminders: [],
      meta: { onboarded: false, hasSample: false }
    };
  }

  // ---- validation: each returns true when the record is safe to keep ----
  const isNum = (x) => typeof x === 'number' && isFinite(x);
  const okMoney = (x) => isNum(x) && x > 0 && x <= 1e8;
  const hasId = (r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id;
  const validators = {
    allowances: (r) => hasId(r) && okMoney(r.amount) && u.isValidISO(r.date),
    expenses: (r) => hasId(r) && okMoney(r.amount) && u.isValidISO(r.date) && typeof r.categoryId === 'string',
    goals: (r) => hasId(r) && typeof r.name === 'string' && okMoney(r.target),
    savingsTx: (r) => hasId(r) && typeof r.goalId === 'string' && okMoney(r.amount) && u.isValidISO(r.date) && (r.type === 'deposit' || r.type === 'withdraw'),
    requirements: (r) => hasId(r) && typeof r.name === 'string' && isNum(r.estimated) && r.estimated >= 0,
    reminders: (r) => hasId(r) && typeof r.title === 'string' && u.isValidISO(r.date),
    budgets: (r) => hasId(r) && typeof r.name === 'string' && isNum(r.limit) && r.limit >= 0 && Array.isArray(r.categoryIds),
    categories: (r) => hasId(r) && typeof r.name === 'string' && GROUPS.some((g) => g.id === r.group)
  };

  // Turn whatever we loaded into a complete, safe state. Returns the state and how many records were dropped.
  function normalize(raw) {
    const base = defaultState();
    let dropped = 0;
    if (!raw || typeof raw !== 'object') return { state: base, dropped: 0 };

    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    Object.keys(base.settings).forEach((k) => {
      if (k === 'notifications') {
        const n = s.notifications && typeof s.notifications === 'object' ? s.notifications : {};
        Object.keys(base.settings.notifications).forEach((nk) => { if (typeof n[nk] === 'boolean') base.settings.notifications[nk] = n[nk]; });
      } else if (typeof base.settings[k] === typeof s[k]) {
        base.settings[k] = s[k];
      }
    });
    if (!isNum(base.settings.startingBalance)) base.settings.startingBalance = 0;
    if (!u.CURRENCIES[base.settings.currency]) base.settings.currency = 'PHP';
    if (!FREQUENCIES[base.settings.allowanceFrequency]) base.settings.allowanceFrequency = 'monthly';
    if (base.settings.theme !== 'dark') base.settings.theme = 'light';

    ['allowances', 'expenses', 'goals', 'savingsTx', 'requirements', 'reminders'].forEach((k) => {
      const list = Array.isArray(raw[k]) ? raw[k] : [];
      const seen = new Set();
      list.forEach((r) => {
        if (validators[k](r) && !seen.has(r.id)) { seen.add(r.id); base[k].push(r); } else dropped++;
      });
    });

    // Default categories always stay; only well-formed custom ones are added on top.
    if (Array.isArray(raw.categories)) {
      raw.categories.forEach((c) => {
        if (validators.categories(c) && c.custom && !base.categories.some((x) => x.id === c.id)) {
          base.categories.push({ id: c.id, name: String(c.name).slice(0, 40), group: c.group, defaultType: c.defaultType === 'need' ? 'need' : 'want', custom: true });
        }
      });
    }
    if (Array.isArray(raw.budgets) && raw.budgets.length) {
      base.budgets = raw.budgets.filter((b) => { const ok = validators.budgets(b); if (!ok) dropped++; return ok; });
    }
    if (raw.meta && typeof raw.meta === 'object') {
      base.meta.onboarded = !!raw.meta.onboarded;
      base.meta.hasSample = !!raw.meta.hasSample;
      if (raw.meta.sampleBackup && typeof raw.meta.sampleBackup === 'object') base.meta.sampleBackup = raw.meta.sampleBackup;
    }
    // Savings entries pointing at a goal that no longer exists would never show up, so drop them.
    const goalIds = new Set(base.goals.map((g) => g.id));
    base.savingsTx = base.savingsTx.filter((t) => { const ok = goalIds.has(t.goalId); if (!ok) dropped++; return ok; });
    return { state: base, dropped: dropped };
  }

  const store = {
    KEY: KEY, GROUPS: GROUPS, METHODS: METHODS, SOURCES: SOURCES, FREQUENCIES: FREQUENCIES,
    state: defaultState(), persistent: true, loadNotice: '', listeners: [],

    defaultState: defaultState, normalize: normalize,

    // Read saved data. If it's unreadable we keep a copy of it aside and start fresh instead of crashing.
    load: function () {
      let text = null;
      try { text = localStorage.getItem(KEY); } catch (e) { store.persistent = false; }
      if (!text) { store.state = defaultState(); return; }
      try {
        const res = normalize(JSON.parse(text));
        store.state = res.state;
        if (res.dropped) store.loadNotice = res.dropped + ' damaged record(s) were skipped while loading your data.';
      } catch (e) {
        try { localStorage.setItem(KEY + '.corrupt.' + Date.now(), text); } catch (e2) { /* nothing more we can do */ }
        store.state = defaultState();
        store.loadNotice = 'Your saved data could not be read, so PennyWise started fresh. A copy of the damaged data was kept in your browser.';
      }
    },

    // Save the changes immediately so the user doesn't lose her entries after refreshing.
    save: function () {
      try {
        localStorage.setItem(KEY, JSON.stringify(store.state));
        store.persistent = true;
      } catch (e) {
        store.persistent = false;
        if (PW.ui && PW.ui.toast) PW.ui.toast("Your browser wouldn't let PennyWise save. Export a backup from Settings so nothing is lost.", 'error');
      }
      store.listeners.forEach((fn) => fn());
    },

    onChange: function (fn) { store.listeners.push(fn); },

    list: function (coll) { return store.state[coll]; },
    find: function (coll, id) { return store.state[coll].find((r) => r.id === id) || null; },
    add: function (coll, rec) {
      rec.id = rec.id || u.uid(coll.slice(0, 3));
      rec.createdAt = rec.createdAt || new Date().toISOString();
      store.state[coll].push(rec); store.save(); return rec;
    },
    update: function (coll, id, patch) {
      const rec = store.find(coll, id);
      if (rec) { Object.assign(rec, patch); store.save(); }
      return rec;
    },
    remove: function (coll, id) {
      const i = store.state[coll].findIndex((r) => r.id === id);
      if (i >= 0) { store.state[coll].splice(i, 1); store.save(); return true; }
      return false;
    },

    categoryById: function (id) { return store.state.categories.find((c) => c.id === id) || null; },
    categoryName: function (id) { const c = store.categoryById(id); return c ? c.name : 'Uncategorized'; },
    categoryGroup: function (id) { const c = store.categoryById(id); return c ? c.group : 'personal'; },

    replaceAll: function (newState) { store.state = newState; store.save(); },
    reset: function () { store.state = defaultState(); store.save(); },

    exportJSON: function () {
      return JSON.stringify({ app: 'PennyWise', exportedAt: new Date().toISOString(), data: store.state }, null, 2);
    },
    // Parses a backup file. Doesn't touch the live data until the caller confirms.
    parseBackup: function (text) {
      let obj;
      try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: "That file isn't valid JSON, so it can't be a PennyWise backup." }; }
      const data = obj && obj.app === 'PennyWise' && obj.data ? obj.data : obj;
      if (!data || typeof data !== 'object' || !Array.isArray(data.expenses) || !data.settings) {
        return { ok: false, error: "This file doesn't look like a PennyWise backup." };
      }
      const res = normalize(data);
      res.state.meta.onboarded = true;
      return { ok: true, state: res.state, dropped: res.dropped };
    }
  };

  PW.store = store;
})();

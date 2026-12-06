// Optional starter data. Every record gets sample:true so it can be removed in one click from Settings.
// Dates are built relative to today so the dashboard never looks stale.
(function () {
  'use strict';
  const u = PW.util;

  // [fraction of the month, name, category, amount, method, type, dutyType]
  const THIS_MONTH = [
    [0.10, 'Groceries (rice, eggs, canned goods)', 'food', 350, 'Cash', 'need'],
    [0.20, 'Lunch at the canteen', 'food', 85, 'Cash', 'need'],
    [0.30, 'Dinner near the dorm', 'food', 120, 'Cash', 'need'],
    [0.55, 'Groceries', 'food', 300, 'GCash', 'need'],
    [0.75, 'Lunch with classmates', 'food', 145, 'Cash', 'need'],
    [0.95, 'Dinner and drinking water refill', 'food', 200, 'Cash', 'need'],
    [0.08, 'Jeepney fare (week 1)', 'transportation', 200, 'Cash', 'need'],
    [0.30, 'Jeepney fare (week 2)', 'transportation', 200, 'Cash', 'need'],
    [0.55, 'Jeepney fare (week 3)', 'transportation', 200, 'Cash', 'need'],
    [0.85, 'Tricycle and jeepney fare', 'transportation', 200, 'Cash', 'need'],
    [0.12, 'Notebooks and pens', 'school-supplies', 180, 'Cash', 'need'],
    [0.50, 'Bond paper and folders', 'school-supplies', 320, 'Cash', 'need'],
    [0.15, 'Hygiene essentials', 'personal-care', 180, 'Cash', 'need'],
    [0.60, 'Feminine care items', 'personal-care', 120, 'Cash', 'need'],
    [0.10, 'Mobile data promo', 'mobile-data', 100, 'GCash', 'need'],
    [0.60, 'Mobile data promo', 'mobile-data', 100, 'GCash', 'need'],
    [0.30, 'Gloves and masks (box)', 'clinical-supplies', 200, 'Cash', 'need', 'supplies'],
    [0.35, 'Duty transportation', 'duty-transport', 150, 'Cash', 'need', 'transport'],
    [0.65, 'Penlight and small supplies', 'clinical-supplies', 150, 'Cash', 'need', 'supplies'],
    [0.40, 'Snacks between classes', 'snacks', 60, 'Cash', 'want'],
    [0.45, 'Milk tea with friends', 'social', 130, 'GCash', 'want']
  ];
  const LAST_MONTH = [
    [0.08, 'Groceries', 'food', 400, 'Cash', 'need'], [0.30, 'Groceries', 'food', 380, 'GCash', 'need'],
    [0.55, 'Lunch and dinner', 'food', 270, 'Cash', 'need'], [0.85, 'Groceries', 'food', 300, 'Cash', 'need'],
    [0.10, 'Jeepney fare', 'transportation', 180, 'Cash', 'need'], [0.35, 'Jeepney fare', 'transportation', 180, 'Cash', 'need'],
    [0.60, 'Jeepney fare', 'transportation', 170, 'Cash', 'need'], [0.90, 'Jeepney fare', 'transportation', 170, 'Cash', 'need'],
    [0.20, 'Printing handouts', 'printing', 150, 'Cash', 'need'], [0.50, 'Notebooks, folders, pens', 'school-supplies', 500, 'Cash', 'need'],
    [0.25, 'Toiletries', 'personal-care', 250, 'Cash', 'need'], [0.40, 'Mobile data promo', 'mobile-data', 200, 'GCash', 'need'],
    [0.45, 'Duty transportation', 'duty-transport', 150, 'Cash', 'need', 'transport'],
    [0.70, 'Duty supplies', 'clinical-supplies', 250, 'Cash', 'need', 'supplies'],
    [0.80, 'Movie night', 'entertainment', 250, 'GCash', 'want'], [0.35, 'Milk tea', 'social', 140, 'GCash', 'want']
  ];

  function dayIn(key, frac, maxDay) {
    return key + '-' + u.pad(u.clamp(Math.round(frac * maxDay), 1, maxDay));
  }

  function apply() {
    const store = PW.store; const st = store.state;
    const today = u.todayISO();
    const thisKey = u.monthKey(today);
    const lastKey = u.shiftMonth(thisKey, -1);
    const todayDay = Number(today.slice(8, 10));
    const lastDays = u.monthBounds(lastKey).days;
    const mk = (extra) => Object.assign({ sample: true, createdAt: new Date().toISOString() }, extra);

    function addExpenses(rows, key, maxDay, extra) {
      rows.forEach((r) => {
        st.expenses.push(mk({
          id: u.uid('exp'), name: r[1], amount: r[3], categoryId: r[2], date: dayIn(key, r[0], maxDay),
          method: r[4], type: r[5], notes: '', duty: !!r[6], dutyType: r[6] || ''
        }));
      });
    }
    addExpenses(THIS_MONTH, thisKey, todayDay);
    addExpenses(LAST_MONTH, lastKey, lastDays);

    // Allowance: ₱5,000 on the first of each month.
    [thisKey, lastKey].forEach((k) => {
      st.allowances.push(mk({ id: u.uid('alw'), source: 'Monthly allowance', amount: 5000, date: k + '-01', frequency: 'monthly', notes: 'From Mama' }));
    });

    // Savings goals, with the money moved from the balance each month.
    const ef = mk({ id: u.uid('goal'), name: 'Emergency Fund', target: 3000, targetDate: u.addDays(today, 120), description: 'Three months of basic needs, just in case.' });
    const uni = mk({ id: u.uid('goal'), name: 'Midwifery Uniform', target: 2500, targetDate: u.addDays(today, 45), description: 'For the next clinical rotation.' });
    const fi = mk({ id: u.uid('goal'), name: 'Future Independence Fund', target: 20000, targetDate: u.addDays(today, 365), description: 'Slowly building my own safety net.' });
    st.goals.push(ef, uni, fi);
    const tx = (goal, type, amount, date, note, fromBalance) => st.savingsTx.push(mk({ id: u.uid('sav'), goalId: goal.id, type: type, amount: amount, date: date, note: note, fromBalance: fromBalance }));
    tx(ef, 'deposit', 1900, lastKey + '-01', 'Starting amount', false);
    tx(ef, 'deposit', 300, lastKey + '-02', 'Monthly saving', true);
    tx(uni, 'deposit', 200, lastKey + '-02', 'Monthly saving', true);
    tx(ef, 'deposit', 300, thisKey + '-02', 'Monthly saving', true);
    tx(uni, 'deposit', 200, thisKey + '-02', 'Monthly saving', true);

    // School requirements, one of them already partly paid through a real expense.
    const reqs = [
      ['Midwifery uniform set (2 pcs)', 'Uniform', 1800, 0, u.addDays(today, 14), 'High', 'not_purchased'],
      ['Maternal and Child Health textbook', 'Books', 1500, 500, u.addDays(today, 30), 'Medium', 'partial'],
      ['Name pin and ID lace', 'Required Materials', 400, 350, u.addDays(today, -10), 'Low', 'completed'],
      ['Laboratory fee (Anatomy lab)', 'Laboratory', 600, 0, u.addDays(today, 7), 'Medium', 'not_purchased'],
      ['Miscellaneous school fees', 'School Fees', 750, 0, u.addDays(today, 20), 'Medium', 'not_purchased']
    ].map((r) => {
      const rec = mk({ id: u.uid('req'), name: r[0], type: r[1], estimated: r[2], actual: r[3], deadline: r[4], priority: r[5], status: r[6], notes: '' });
      st.requirements.push(rec); return rec;
    });
    st.expenses.push(mk({ id: u.uid('exp'), name: 'Maternal and Child Health textbook (first payment)', amount: 500, categoryId: 'medical-learning', date: dayIn(thisKey, 0.5, todayDay), method: 'GCash', type: 'need', notes: '', reqId: reqs[1].id }));
    st.expenses.push(mk({ id: u.uid('exp'), name: 'Name pin and ID lace', amount: 350, categoryId: 'clinical-requirements', date: dayIn(lastKey, 0.6, lastDays), method: 'Cash', type: 'need', notes: '', reqId: reqs[2].id }));
    st.reminders.push(mk({ id: u.uid('rem'), title: 'Clinical orientation fee', date: u.addDays(today, 5), amount: 100, notes: 'Pay at the registrar' }));

    // Budget limits that add up to the monthly budget. I remember what the settings were before,
    // so removing the sample data can put them back without touching anything she changed herself.
    const limits = { 'b-food': 1500, 'b-transport': 1100, 'b-school': 700, 'b-clinical': 1300, 'b-care': 400, 'b-data': 300, 'b-personal': 300 };
    st.meta.sampleBackup = { startingBalance: st.settings.startingBalance, monthlyBudget: st.settings.monthlyBudget, dutyBudget: st.settings.dutyBudget };
    st.settings.startingBalance = 1500; st.settings.monthlyBudget = 5600; st.settings.dutyBudget = 600;
    st.budgets.forEach((b) => { if (limits[b.id] != null) { b.sampleBackup = b.limit; b.sampleLimit = limits[b.id]; b.limit = limits[b.id]; } });
    st.meta.hasSample = true;
    store.save();
  }

  // Removes only the records created by apply(); anything she added herself stays.
  function remove() {
    const st = PW.store.state;
    ['allowances', 'expenses', 'goals', 'savingsTx', 'requirements', 'reminders'].forEach((k) => {
      st[k] = st[k].filter((r) => !r.sample);
    });
    const bk = st.meta.sampleBackup;
    if (bk) {
      if (st.settings.startingBalance === 1500) st.settings.startingBalance = bk.startingBalance;
      if (st.settings.monthlyBudget === 5600) st.settings.monthlyBudget = bk.monthlyBudget;
      if (st.settings.dutyBudget === 600) st.settings.dutyBudget = bk.dutyBudget;
    }
    st.budgets.forEach((b) => { if (b.sampleBackup != null) { if (b.limit === b.sampleLimit) b.limit = b.sampleBackup; delete b.sampleBackup; delete b.sampleLimit; } });
    delete st.meta.sampleBackup;
    st.meta.hasSample = false;
    PW.store.save();
  }

  PW.sample = { apply: apply, remove: remove };
})();

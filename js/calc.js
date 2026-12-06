// All the money maths lives here so the dashboard, budget page and reports agree with each other.
(function () {
  'use strict';
  const u = PW.util;
  const S = () => PW.store.state;
  const C = {};

  const inRange = (iso, from, to) => (!from || iso >= from) && (!to || iso <= to);
  C.inRange = inRange;
  C.expenses = (from, to) => S().expenses.filter((e) => inRange(e.date, from, to));
  C.allowances = (from, to) => S().allowances.filter((a) => inRange(a.date, from, to));
  C.savingsTx = (from, to) => S().savingsTx.filter((t) => inRange(t.date, from, to));
  C.monthExpenses = (key) => { const b = u.monthBounds(key); return C.expenses(b.start, b.end); };
  C.monthIncome = (key) => { const b = u.monthBounds(key); return u.sum(C.allowances(b.start, b.end), (a) => a.amount); };
  C.sumAmount = (list) => u.sum(list, (x) => x.amount);

  // ---- savings ----
  C.goalBalance = (goalId, asOf) => u.sum(S().savingsTx.filter((t) => t.goalId === goalId && (!asOf || t.date <= asOf)), (t) => (t.type === 'deposit' ? t.amount : -t.amount));
  C.totalSavings = (asOf) => u.sum(S().goals, (g) => C.goalBalance(g.id, asOf));
  C.goalProgress = (g) => {
    const saved = C.goalBalance(g.id);
    return { saved: saved, remaining: Math.max(0, u.round2(g.target - saved)), pct: u.clamp((saved / g.target) * 100, 0, 100), done: saved >= g.target };
  };
  // Only deposits taken from the balance leave it; every withdrawal goes back in. This is what keeps transfers from being double counted.
  C.netMovedToSavings = (from, to) => u.sum(C.savingsTx(from, to), (t) => (t.type === 'deposit' ? (t.fromBalance === false ? 0 : t.amount) : -t.amount));

  // ---- balance ----
  // Starting balance + income - expenses - money held in savings (taken from the balance).
  C.balance = () => u.round2(S().settings.startingBalance + C.sumAmount(S().allowances) - C.sumAmount(S().expenses) - C.netMovedToSavings());

  // ---- categories ----
  C.isSavingsCategory = (id) => PW.store.categoryGroup(id) === 'savings';
  C.isMidwifery = (e) => PW.store.categoryGroup(e.categoryId) === 'midwifery' || !!e.duty;
  C.categoryTotals = (list) => {
    const map = {};
    list.forEach((e) => { map[e.categoryId] = (map[e.categoryId] || 0) + e.amount; });
    return Object.keys(map).map((id) => ({ id: id, name: PW.store.categoryName(id), value: u.round2(map[id]) })).sort((a, b) => b.value - a.value);
  };
  C.needWant = (list) => {
    const need = u.sum(list.filter((e) => e.type !== 'want'), (e) => e.amount);
    return { need: need, want: u.sum(list.filter((e) => e.type === 'want'), (e) => e.amount) };
  };

  // ---- budget ----
  // 80% and above is "approaching", anything past the limit is "over".
  C.status = (spent, limit) => {
    if (!(limit > 0)) return 'none';
    if (spent > limit) return 'over';
    return spent / limit >= 0.8 ? 'warn' : 'ok';
  };
  C.monthlyBudgetUsage = (key) => {
    const budget = S().settings.monthlyBudget || 0;
    const spent = C.sumAmount(C.monthExpenses(key));
    return { budget: budget, spent: spent, remaining: u.round2(budget - spent), pct: budget > 0 ? (spent / budget) * 100 : 0, status: C.status(spent, budget) };
  };
  C.envelopeUsage = (key, extraExpenses) => {
    const list = extraExpenses || C.monthExpenses(key);
    const covered = new Set();
    const rows = S().budgets.map((b) => {
      b.categoryIds.forEach((id) => covered.add(id));
      const spent = u.sum(list.filter((e) => b.categoryIds.includes(e.categoryId)), (e) => e.amount);
      return { budget: b, spent: spent, remaining: u.round2(b.limit - spent), pct: b.limit > 0 ? (spent / b.limit) * 100 : 0, status: C.status(spent, b.limit) };
    });
    const loose = list.filter((e) => !covered.has(e.categoryId));
    return { rows: rows, unassigned: { spent: C.sumAmount(loose), categories: C.categoryTotals(loose) }, totalLimit: u.sum(S().budgets, (b) => b.limit) };
  };
  C.envelopeFor = (categoryId) => S().budgets.find((b) => b.categoryIds.includes(categoryId)) || null;

  // After saving an expense, tell her if its budget line just crossed into "approaching" or "over".
  C.budgetAlertFor = (expense) => {
    const env = C.envelopeFor(expense.categoryId);
    if (!env || !(env.limit > 0)) return null;
    const key = u.monthKey(expense.date);
    const all = C.monthExpenses(key);
    const spentAfter = u.sum(all.filter((e) => env.categoryIds.includes(e.categoryId)), (e) => e.amount);
    const spentBefore = u.round2(spentAfter - expense.amount);
    const before = C.status(spentBefore, env.limit); const after = C.status(spentAfter, env.limit);
    if (before === after) return null;
    if (after === 'over') return env.name + ' is now ' + u.money(spentAfter - env.limit) + ' over its limit. You can keep tracking; this is just a heads-up.';
    if (after === 'warn') return env.name + ' is at ' + u.pct((spentAfter / env.limit) * 100) + ' of its limit for the month.';
    return null;
  };

  // ---- daily allowance ----
  // Remaining spendable money divided by the days left in the month (today included).
  C.dailyAllowance = (key) => {
    const today = u.todayISO(); const b = u.monthBounds(key);
    let days;
    if (today > b.end) days = 0; else if (today < b.start) days = b.days; else days = u.diffDays(today, b.end) + 1;
    const usage = C.monthlyBudgetUsage(key); const bal = C.balance();
    let spendable; let basis;
    if (usage.budget > 0) {
      spendable = Math.max(0, usage.remaining); basis = 'budget';
      if (bal < spendable) { spendable = Math.max(0, bal); basis = 'balance'; }
    } else { spendable = Math.max(0, bal); basis = 'balance'; }
    const spentToday = key === u.monthKey(today) ? C.sumAmount(C.expenses(today, today)) : 0;
    return { amount: days > 0 ? u.round2(spendable / days) : 0, days: days, spendable: u.round2(spendable), basis: basis, spentToday: spentToday, overBudget: usage.budget > 0 && usage.remaining < 0 };
  };

  // ---- recurring allowance ----
  C.nextAllowance = () => {
    const rec = S().allowances.filter((a) => a.frequency && a.frequency !== 'once').sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (!rec) return null;
    let next;
    if (rec.frequency === 'weekly') next = u.addDays(rec.date, 7);
    else if (rec.frequency === 'biweekly') next = u.addDays(rec.date, 14);
    else if (rec.frequency === 'semimonthly') next = u.addDays(rec.date, 15);
    else next = u.addMonths(rec.date, 1);
    return { date: next, source: rec.source, amount: rec.amount, frequency: rec.frequency, overdue: next < u.todayISO() };
  };

  // ---- upcoming items (school requirements and reminders) ----
  C.upcoming = (withinDays) => {
    const today = u.todayISO(); const limit = withinDays != null ? u.addDays(today, withinDays) : null;
    const items = [];
    S().requirements.forEach((r) => {
      if (r.status !== 'completed' && r.deadline && u.isValidISO(r.deadline) && (!limit || r.deadline <= limit)) {
        items.push({ kind: 'requirement', id: r.id, title: r.name, date: r.deadline, amount: Math.max(0, r.estimated - (r.actual || 0)), priority: r.priority });
      }
    });
    S().reminders.forEach((r) => {
      if (r.date >= today && (!limit || r.date <= limit)) items.push({ kind: 'reminder', id: r.id, title: r.title, date: r.date, amount: r.amount || 0 });
    });
    return items.sort((a, b) => (a.date < b.date ? -1 : 1));
  };

  PW.calc = C;
})();

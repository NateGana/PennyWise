// Simple rule-based suggestions. Everything here is plain JavaScript reading the user's own records;
// there is no AI service behind it, and the wording stays encouraging on purpose.
(function () {
  'use strict';
  const u = PW.util; const C = PW.calc;
  const S = () => PW.store.state;

  function generate(monthKey) {
    const out = [];
    const today = u.todayISO(); const nowKey = u.monthKey(today);
    const key = monthKey || nowKey;
    const st = S();
    const add = (type, icon, text, priority) => out.push({ type: type, icon: icon, text: text, priority: priority || 5 });

    if (!st.expenses.length && !st.allowances.length) {
      add('info', 'bulb', 'Add your first allowance and a few expenses and PennyWise will start giving you tips based on your own spending.', 1);
      return out;
    }

    const monthList = C.monthExpenses(key);
    const monthTotal = C.sumAmount(monthList);
    const usage = C.monthlyBudgetUsage(key);
    const daily = C.dailyAllowance(key);

    // Budget room left this month.
    if (usage.budget > 0 && usage.remaining > 0 && daily.days > 0) {
      add('good', 'check', 'You still have ' + u.money(usage.remaining) + ' available in your monthly budget. That is about ' + u.money(daily.amount) + ' a day for the rest of the month.', 2);
    } else if (usage.budget > 0 && usage.remaining < 0) {
      add('warn', 'alert', 'You have gone ' + u.money(-usage.remaining) + ' past your monthly budget. It happens. Trimming a few wants for the rest of the month can bring things back on track.', 1);
    } else if (usage.budget === 0) {
      add('info', 'pie', 'Set a monthly budget on the Budget page and PennyWise can work out a daily spending amount for you.', 3);
    }

    // Budget lines that are close or over.
    C.envelopeUsage(key).rows.forEach((r) => {
      if (r.status === 'over') add('warn', 'alert', r.budget.name + ' is ' + u.money(-r.remaining) + ' over its ' + u.money(r.budget.limit) + ' limit. You can move some budget over from another line if you need to.', 2);
      else if (r.status === 'warn') add('warn', 'alert', r.budget.name + ' is ' + u.pct(r.pct) + ' used, with ' + u.money(r.remaining) + ' left in that line.', 3);
    });

    // Food over the last 7 days.
    const foodIds = (st.budgets.find((b) => b.id === 'b-food') || { categoryIds: ['food', 'snacks', 'drinking-water'] }).categoryIds;
    const weekFood = u.sum(C.expenses(u.addDays(today, -6), today).filter((e) => foodIds.includes(e.categoryId)), (e) => e.amount);
    if (weekFood > 0) add('tip', 'bulb', 'You spent ' + u.money(weekFood) + ' on food this week. Preparing meals in advance or bringing baon can help stretch it.', 4);

    // Transportation compared with the same stretch of last month.
    if (key === nowKey) {
      const day = Number(today.slice(8, 10)); const prevKey = u.shiftMonth(key, -1); const pb = u.monthBounds(prevKey);
      const prevEnd = prevKey + '-' + u.pad(Math.min(day, pb.days));
      const tIds = ['transportation', 'duty-transport'];
      const now = u.sum(monthList.filter((e) => tIds.includes(e.categoryId)), (e) => e.amount);
      const before = u.sum(C.expenses(pb.start, prevEnd).filter((e) => tIds.includes(e.categoryId)), (e) => e.amount);
      if (before > 0 && now > before * 1.1 && now - before >= 50) add('tip', 'trend', 'Your transportation expenses are higher this month compared to last month (' + u.money(now) + ' vs ' + u.money(before) + ' at this point). Combining trips could help.', 4);
      else if (before > 0 && now < before * 0.9 && before - now >= 50) add('good', 'trend', 'Transportation is down by ' + u.money(before - now) + ' compared to the same point last month. Nice work.', 5);
    }

    // School and midwifery share.
    if (monthTotal > 0) {
      const school = u.sum(monthList.filter((e) => { const g = PW.store.categoryGroup(e.categoryId); return g === 'education' || g === 'midwifery'; }), (e) => e.amount);
      const share = (school / monthTotal) * 100;
      if (share >= 15) add('info', 'book', 'Your school and midwifery expenses account for ' + u.pct(share) + ' of your spending this month.', 5);
      const nw = C.needWant(monthList); const wantShare = (nw.want / monthTotal) * 100;
      if (wantShare >= 35) add('tip', 'bulb', 'Wants make up ' + u.pct(wantShare) + ' of this month\'s spending. A small monthly limit for wants could free up room for savings.', 5);
      else if (wantShare <= 15) add('good', 'sparkle', 'Only ' + u.pct(wantShare) + ' of your spending this month went to wants. You are keeping your priorities clear.', 6);
    }

    // Savings goals.
    st.goals.forEach((g) => {
      const p = C.goalProgress(g);
      if (p.done) add('good', 'sparkle', 'You reached your ' + g.name + ' goal. That is a real achievement.', 3);
      else if (p.pct >= 80) add('good', 'target', 'You are close to reaching your ' + g.name + ' goal. Only ' + u.money(p.remaining) + ' to go.', 2);
    });
    if (key === nowKey && st.goals.length) {
      const b = u.monthBounds(key);
      const saved = u.sum(C.savingsTx(b.start, b.end).filter((t) => t.type === 'deposit'), (t) => t.amount);
      if (saved === 0) add('tip', 'piggy', 'You have not added to your savings this month yet. Even a small amount like ' + u.money(50) + ' keeps the habit going.', 5);
    }

    // Upcoming deadlines.
    if (st.settings.notifications.deadlineReminders) {
      C.upcoming(7).slice(0, 2).forEach((it) => add('info', 'clock', it.title + ' is due ' + u.relativeDay(it.date) + (it.amount ? ' (about ' + u.money(it.amount) + ').' : '.'), 2));
    }
    if (st.settings.notifications.allowanceReminders) {
      const next = C.nextAllowance();
      if (next && !next.overdue && u.diffDays(today, next.date) <= 3) add('info', 'wallet', 'Your next ' + next.source.toLowerCase() + ' is expected ' + u.relativeDay(next.date) + '.', 3);
    }

    // Days without spending.
    if (key === nowKey) {
      const day = Number(today.slice(8, 10));
      const spendDays = new Set(monthList.map((e) => e.date)).size;
      const free = day - spendDays;
      if (day >= 7 && free >= 3) add('good', 'leaf', 'You had ' + u.plural(free, 'day') + ' without spending this month. Small habits add up.', 6);
    }

    return out.sort((a, b) => a.priority - b.priority);
  }

  PW.insights = { generate: generate };
})();

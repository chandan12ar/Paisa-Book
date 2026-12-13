/**
 * Plain-language advice from a MonthPlan. Rules only, no guessing: each item says what was seen and
 * the numbers behind it. Amounts go through `fmt`, so the screen can hide them in privacy mode.
 */
import { FOR_WHOM_LABELS } from '../quicktag/for-whom';
import type { MonthPlan } from './plan';

export type AdviceTone = 'warn' | 'tip' | 'good';

export interface Advice {
  id: string;
  tone: AdviceTone;
  /** Never holds an amount, so it is safe to show in privacy mode. */
  title: string;
  body: string;
  /** Money a month this would free up, when that can be said. */
  saving: number | null;
  weight: number;
}

export const EMI_SHARE_HIGH = 40; // percent of the month's money

export function buildAdvice(p: MonthPlan, fmt: (paise: number) => string): Advice[] {
  const out: Advice[] = [];
  const money = p.money.amount;
  const paced = p.daysElapsed >= 7 && p.daysElapsed < p.daysInMonth;

  if (p.free != null && p.free < 0 && money != null) {
    const need = money - p.free;
    out.push({
      id: 'short',
      tone: 'warn',
      title: "This month's plan doesn't add up",
      body: `Commitments, savings and usual spending come to ${fmt(need)}, which is ${fmt(-p.free)} more than the ${fmt(money)} you have this month. Cutting back on the spending below closes the gap.`,
      saving: null,
      weight: -p.free,
    });
  }

  if (p.repay.urgentShort > 0) {
    out.push({
      id: 'repay_urgent',
      tone: 'warn',
      title: 'A repayment is overdue or due this month',
      body: `${fmt(p.repay.urgentShort)} you owe is overdue or due this month and the plan can't cover it. Ask for more time now rather than after the date.`,
      saving: null,
      weight: p.repay.urgentShort,
    });
  } else if (p.repay.owedTotal > 0 && p.repay.thisMonth === 0 && p.free != null) {
    out.push({
      id: 'repay_none',
      tone: 'warn',
      title: 'Nothing spare for paying people back',
      body: `You owe ${fmt(p.repay.owedTotal)}. Freeing up even ${fmt(Math.min(p.repay.owedTotal, 200_000))} a month by cutting back below would start clearing it.`,
      saving: null,
      weight: p.repay.owedTotal / 4,
    });
  }

  if (p.budget.amount != null) {
    const b = p.budget.amount;
    if (p.thisMonth.spent > b) {
      out.push({
        id: 'budget_over',
        tone: 'warn',
        title: "You're over this month's budget",
        body: `${fmt(p.thisMonth.spent)} spent against a ${fmt(b)} budget, ${fmt(p.thisMonth.spent - b)} over.`,
        saving: null,
        weight: p.thisMonth.spent - b,
      });
    } else if (paced && p.budget.projected > b) {
      out.push({
        id: 'budget_pace',
        tone: 'warn',
        title: 'On pace to go over budget',
        body: `${fmt(p.thisMonth.spent)} so far is on pace for ${fmt(p.budget.projected)} by month end, against your ${fmt(b)} budget. Keep to ${fmt(p.budget.perDayLeft ?? 0)} a day for the next ${p.daysLeft} days.`,
        saving: p.budget.projected - b,
        weight: p.budget.projected - b,
      });
    }
  }

  for (const f of p.flags) {
    const label = `${f.name}`;
    if (f.reason === 'over_limit') {
      out.push({
        id: `cat_${f.categoryId}`,
        tone: 'warn',
        title: `${label} is over its limit`,
        body: `${fmt(f.spent)} spent, ${fmt(f.excess)} over the ${fmt(f.limit ?? 0)} limit you set.`,
        saving: f.excess,
        weight: f.excess,
      });
    } else if (f.reason === 'pace_over_limit') {
      const perDay = Math.max(0, Math.floor(((f.limit ?? 0) - f.spent) / p.daysLeft));
      out.push({
        id: `cat_${f.categoryId}`,
        tone: 'warn',
        title: `${label} is heading over its limit`,
        body: `${fmt(f.spent)} so far is on pace for ${fmt(f.projected)}, over your ${fmt(f.limit ?? 0)} limit. Keep to ${fmt(perDay)} a day to stay inside it.`,
        saving: f.excess,
        weight: f.excess,
      });
    } else {
      const pace = paced && f.projected > f.spent ? `, on pace for ${fmt(f.projected)}` : '';
      out.push({
        id: `cat_${f.categoryId}`,
        tone: 'warn',
        title: `You're spending more on ${label}`,
        body: `${fmt(f.spent)} so far${pace}, against your usual ${fmt(f.usual ?? 0)} a month. Keeping it near usual saves about ${fmt(f.excess)}.`,
        saving: f.excess,
        weight: f.excess,
      });
    }
  }

  if (p.smallFood.count >= 6) {
    out.push({
      id: 'small_food',
      tone: 'tip',
      title: 'Lots of small food orders',
      body: `${p.smallFood.count} food orders of ₹500 or less came to ${fmt(p.smallFood.total)} this month. Halving them would save about ${fmt(Math.round(p.smallFood.total / 2))}.`,
      saving: Math.round(p.smallFood.total / 2),
      weight: Math.round(p.smallFood.total / 2),
    });
  }

  for (const j of p.merchantJumps) {
    out.push({
      id: `merchant_${j.merchantId}`,
      tone: 'tip',
      title: `${j.name} is up on last month`,
      body: `${fmt(j.now)} this month against ${fmt(j.prev)} last month.`,
      saving: j.now - j.prev,
      weight: j.now - j.prev,
    });
  }

  for (const n of p.forWhom.notable.slice(0, 2)) {
    const who = n.who === 'other' ? 'others' : FOR_WHOM_LABELS[n.who].toLowerCase();
    const what = n.category.toLowerCase();
    out.push({
      id: `who_${n.category}_${n.who}`,
      tone: 'tip',
      title: `${n.category} for ${who} adds up`,
      body: `You spent ${fmt(n.amount)} on ${what} for ${who} this month, ${n.pct}% of the ${fmt(n.categoryTotal)} on ${what}. Worth a look if that was more than you planned.`,
      saving: null,
      weight: n.amount / 4,
    });
  }

  if (money != null && money > 0 && p.commitments.emis > 0) {
    const pct = Math.round((p.commitments.emis * 100) / money);
    if (pct > EMI_SHARE_HIGH)
      out.push({
        id: 'emi_share',
        tone: 'warn',
        title: `EMIs take ${pct}% of your money`,
        body: `${fmt(p.commitments.emis)} of ${fmt(money)} goes to EMIs this month. Above ${EMI_SHARE_HIGH}% leaves little room, so hold off new loans until one closes.`,
        saving: null,
        weight: p.commitments.emis - (money * EMI_SHARE_HIGH) / 100,
      });
  }

  if (p.commitments.subscriptions > 0) {
    const heavy = money != null && p.commitments.subscriptions * 10 > money;
    out.push({
      id: 'subs',
      tone: heavy ? 'warn' : 'tip',
      title: 'Check your subscriptions',
      body: `Subscriptions cost ${fmt(p.commitments.subscriptions)} this month, ${fmt(p.commitments.subscriptions * 12)} a year. Cancel any you didn't use this month.`,
      saving: null,
      weight: p.commitments.subscriptions,
    });
  }

  if (p.lent.overdue.length) {
    const total = p.lent.overdue.reduce((s, d) => s + d.remaining, 0);
    const names = p.lent.overdue
      .map((d) => d.person)
      .slice(0, 3)
      .join(', ');
    out.push({
      id: 'lent_overdue',
      tone: 'tip',
      title: 'Money owed to you is overdue',
      body: `${fmt(total)} is overdue from ${names}. Asking for it back gives this month more room.`,
      saving: null,
      weight: total,
    });
  }

  if (p.savingsGoal > 0) {
    out.push({
      id: 'savings_goal',
      tone: 'tip',
      title: 'Savings goal still open',
      body: `Move ${fmt(p.savingsGoal)} to savings early in the month, so it doesn't get spent.`,
      saving: null,
      weight: 0,
    });
  }

  if (p.thisMonth.earned > 0 && p.thisMonth.kept > 0) {
    out.push({
      id: 'kept',
      tone: 'good',
      title: "You're keeping money this month",
      body: `Earned ${fmt(p.thisMonth.earned)}, spent ${fmt(p.thisMonth.spent)}${p.thisMonth.emiPaid ? ` and paid ${fmt(p.thisMonth.emiPaid)} in EMIs` : ''}, so ${fmt(p.thisMonth.kept)} is left so far.`,
      saving: null,
      weight: 0,
    });
  }

  if (p.money.source === 'none') {
    out.push({
      id: 'need_money',
      tone: 'tip',
      title: 'Add the money you have this month',
      body: 'Type it in above, or add your salary under Money, so the plan can say what you can pay back.',
      saving: null,
      weight: 0,
    });
  }

  const rank: Record<AdviceTone, number> = { warn: 0, tip: 1, good: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone] || b.weight - a.weight);
}

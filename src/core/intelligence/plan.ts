/**
 * Intelligence: this month's money plan (on-device, numbers only).
 *
 * Money for the month
 *   − EMIs and loans due this month
 *   − bills and rent due this month
 *   − subscriptions due this month
 *   − SIPs due this month
 *   − what is left of the monthly savings goal
 *   − usual everyday spending (average of up to 3 full months before this one)
 *   − a 5% cushion for surprises
 *   = free money, which the repayment planner can give to people you owe.
 *
 * Every figure is kept so the screen can show the working. Card bills are left out of the commitments
 * because the card spending behind them is already in everyday spending.
 */
import { daysInMonth, diffDays, type ISODate } from '../dates';
import { addMonths } from '../emi/schedule';
import type { ObligationType } from '../emi/types';
import { spendByCategoryWho, spendByWho, type WhoShare } from '../insights/for-whom';
import type { ForWhom } from '../quicktag/for-whom';
import { floorStep, planRepayment, type Debt, type RepayPlan, type RepayStrategy } from './repay';

export interface PlanTxn {
  id: string;
  date: ISODate;
  amount: number;
  direction: 'debit' | 'credit';
  kind: string;
  categoryId: string | null;
  merchantId: string | null;
  merchantName: string | null;
  isPerson: boolean | null;
  /** countsAsSpend, decided by the data layer. */
  spend: boolean;
  /** Linked to an EMI, bill or subscription instalment. */
  linked: boolean;
  /** Who it was for (Quick tag); null or missing = not tagged. */
  forWhom?: ForWhom | null;
}

export interface PlanDue {
  obligationId: string;
  name: string;
  type: ObligationType;
  dueDate: ISODate;
  amount: number | null;
  paid: boolean;
}

export interface PlanCategory {
  id: string;
  name: string;
  emoji: string;
  group: string;
  monthlyLimit: number | null;
}

export interface PlanInput {
  today: ISODate;
  txns: readonly PlanTxn[];
  dues: readonly PlanDue[];
  /** Money you borrowed and still owe ('in') and money people owe you ('out'). */
  borrowed: readonly Debt[];
  lent: readonly Debt[];
  categories: readonly PlanCategory[];
  /** Money for the month you typed in, if any. */
  moneyOverride: number | null;
  /** Sum of income sources with an amount, if any. */
  incomeExpected: number | null;
  /** This month's spending budget, if any. */
  budget: number | null;
  savingsGoalLeft: number;
  strategy?: RepayStrategy;
  cushionPct?: number;
}

export type MoneySource = 'set' | 'income' | 'average' | 'none';
export type EverydaySource = 'average' | 'budget' | 'none';

export interface CommitLine {
  name: string;
  type: ObligationType;
  dueDate: ISODate;
  amount: number | null;
  paid: boolean;
}

export interface CategoryFlag {
  categoryId: string;
  name: string;
  emoji: string;
  spent: number;
  /** Month-end figure on the current pace (equals `spent` for a past month or early in the month). */
  projected: number;
  usual: number | null;
  limit: number | null;
  reason: 'above_usual' | 'over_limit' | 'pace_over_limit';
  /** How much bringing it back to usual (or the limit) would save. */
  excess: number;
}

export interface MonthPlan {
  month: string;
  today: ISODate;
  daysElapsed: number;
  daysInMonth: number;
  daysLeft: number;
  money: { amount: number | null; source: MoneySource };
  commitments: {
    emis: number;
    bills: number;
    subscriptions: number;
    sips: number;
    total: number;
    unknownAmounts: number;
    lines: CommitLine[];
  };
  savingsGoal: number;
  everyday: {
    usual: number;
    /** What the plan sets aside: the usual figure, or this month's pace if that is higher. */
    need: number;
    source: EverydaySource;
    monthsUsed: number;
    soFar: number;
    left: number;
    perDayLeft: number;
  };
  cushion: number;
  /** Money for the month minus everything above; null when the money for the month isn't known. */
  free: number | null;
  repay: RepayPlan;
  lent: { total: number; overdue: Debt[] };
  thisMonth: { earned: number; spent: number; emiPaid: number; kept: number; projectedSpend: number };
  budget: { amount: number | null; projected: number; perDayLeft: number | null };
  flags: CategoryFlag[];
  smallFood: { count: number; total: number };
  merchantJumps: { name: string; now: number; prev: number }[];
  forWhom: {
    /** This month's spending by who it was for. */
    byWho: WhoShare[];
    /** Spending on family, friends or others that is a big part of one category (biggest first). */
    notable: WhoNotable[];
  };
}

export interface WhoNotable {
  /** Category label, e.g. "Food" for Food – Self / Family / Friends together. */
  category: string;
  who: Exclude<ForWhom, 'self'>;
  amount: number;
  categoryTotal: number;
  pct: number;
}

export const WHO_NOTABLE_MIN = 100_000; // ₹1,000
export const WHO_NOTABLE_PCT = 25;

export const MIN_FLAG = 50_000; // ₹500
export const SMALL_ORDER = 50_000; // ₹500
export const SMALL_ORDER_COUNT = 6;
const PACE_FROM_DAY = 7;

const monthOf = (d: ISODate) => d.slice(0, 7);

function dim(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return daysInMonth(y, m);
}

/** Everyday spend = spend not linked to a tracked EMI, bill or subscription, minus refunds. */
function everydayByMonth(txns: readonly PlanTxn[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of txns) {
    const m = monthOf(t.date);
    if (t.direction === 'credit' && t.kind === 'refund') out.set(m, (out.get(m) ?? 0) - t.amount);
    else if (t.spend && !t.linked && t.kind !== 'emi') out.set(m, (out.get(m) ?? 0) + t.amount);
  }
  return out;
}

function spendByCategory(txns: readonly PlanTxn[], month: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of txns) {
    if (monthOf(t.date) !== month) continue;
    const k = t.categoryId ?? 'none';
    if (t.direction === 'credit' && t.kind === 'refund') out.set(k, (out.get(k) ?? 0) - t.amount);
    else if (t.spend) out.set(k, (out.get(k) ?? 0) + t.amount);
  }
  return out;
}

export function project(amount: number, elapsed: number, days: number): number {
  return elapsed >= PACE_FROM_DAY && elapsed < days ? Math.round((amount * days) / elapsed) : amount;
}

export function buildPlan(input: PlanInput): MonthPlan {
  const { today } = input;
  const month = monthOf(today);
  const days = dim(month);
  const elapsed = Number(today.slice(8, 10));
  const daysLeft = days - elapsed + 1; // today counts as a day you can still spend
  const prevMonths = [1, 2, 3].map((n) => addMonths(month, -n));
  const monthsWithData = prevMonths.filter((m) => input.txns.some((t) => monthOf(t.date) === m));
  const monthsUsed = monthsWithData.length;

  // This month so far.
  let earned = 0;
  let spent = 0;
  let emiPaid = 0;
  let refunds = 0;
  for (const t of input.txns) {
    if (monthOf(t.date) !== month) continue;
    if (t.direction === 'credit' && t.kind === 'income') earned += t.amount;
    if (t.direction === 'credit' && t.kind === 'refund') refunds += t.amount;
    if (t.spend) spent += t.amount;
    if (t.direction === 'debit' && t.kind === 'emi' && !t.spend) emiPaid += t.amount;
  }
  spent = Math.max(0, spent - refunds);

  // Money for the month.
  const incomeByMonth = new Map<string, number>();
  for (const t of input.txns)
    if (t.direction === 'credit' && t.kind === 'income')
      incomeByMonth.set(monthOf(t.date), (incomeByMonth.get(monthOf(t.date)) ?? 0) + t.amount);
  const incomeMonths = prevMonths.filter((m) => (incomeByMonth.get(m) ?? 0) > 0);
  let money: MonthPlan['money'];
  if (input.moneyOverride != null && input.moneyOverride > 0) money = { amount: input.moneyOverride, source: 'set' };
  else if (input.incomeExpected != null && input.incomeExpected > 0)
    money = { amount: input.incomeExpected, source: 'income' };
  else if (incomeMonths.length)
    money = {
      amount: Math.round(incomeMonths.reduce((s, m) => s + incomeByMonth.get(m)!, 0) / incomeMonths.length),
      source: 'average',
    };
  else money = { amount: null, source: 'none' };

  // Commitments due this month (paid or not: both come out of this month's money).
  const lines: CommitLine[] = input.dues
    .filter((d) => monthOf(d.dueDate) === month && d.type !== 'credit_card')
    .map((d) => ({ name: d.name, type: d.type, dueDate: d.dueDate, amount: d.amount, paid: d.paid }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const sumOf = (types: ObligationType[]) =>
    lines.filter((l) => types.includes(l.type)).reduce((s, l) => s + (l.amount ?? 0), 0);
  const emis = sumOf(['emi']);
  const bills = sumOf(['bill', 'rent']);
  const subscriptions = sumOf(['subscription']);
  const sips = sumOf(['sip']);
  const commitTotal = emis + bills + subscriptions + sips;

  // Everyday spending.
  const everyday = everydayByMonth(input.txns);
  const soFar = Math.max(0, everyday.get(month) ?? 0);
  let usual = 0;
  let everydaySource: EverydaySource = 'none';
  if (monthsUsed) {
    usual = Math.max(
      0,
      Math.round(monthsWithData.reduce((s, m) => s + Math.max(0, everyday.get(m) ?? 0), 0) / monthsUsed),
    );
    everydaySource = 'average';
  } else if (input.budget != null && input.budget > 0) {
    usual = input.budget;
    everydaySource = 'budget';
  }
  const everydayLeft = Math.max(0, usual - soFar);

  const savingsGoal = Math.max(0, input.savingsGoalLeft);
  const cushion = money.amount != null ? floorStep((money.amount * (input.cushionPct ?? 5)) / 100) : 0;
  // If this month is already running above usual, plan with the higher number so the advice stays honest.
  const everydayNeed = Math.max(usual, project(soFar, elapsed, days));
  const free = money.amount != null ? money.amount - commitTotal - savingsGoal - everydayNeed - cushion : null;

  const repay = planRepayment(input.borrowed, Math.max(0, free ?? 0), today, input.strategy ?? 'share');

  // Category flags.
  const now = spendByCategory(input.txns, month);
  const before = prevMonths.filter((m) => monthsWithData.includes(m)).map((m) => spendByCategory(input.txns, m));
  const catById = new Map(input.categories.map((c) => [c.id, c]));
  const flags: CategoryFlag[] = [];
  for (const [id, amt] of now) {
    const c = catById.get(id);
    if (!c || amt <= 0) continue;
    const projected = project(amt, elapsed, days);
    const usualCat = before.length
      ? Math.round(before.reduce((s, b) => s + Math.max(0, b.get(id) ?? 0), 0) / before.length)
      : null;
    const base = {
      categoryId: id,
      name: c.name,
      emoji: c.emoji,
      spent: amt,
      projected,
      usual: usualCat,
      limit: c.monthlyLimit,
    };
    if (c.monthlyLimit != null && c.monthlyLimit > 0 && amt > c.monthlyLimit) {
      flags.push({ ...base, reason: 'over_limit', excess: amt - c.monthlyLimit });
    } else if (c.monthlyLimit != null && c.monthlyLimit > 0 && projected > c.monthlyLimit && elapsed >= PACE_FROM_DAY) {
      flags.push({ ...base, reason: 'pace_over_limit', excess: projected - c.monthlyLimit });
    } else if (usualCat != null && projected >= usualCat * 1.25 && projected - usualCat >= MIN_FLAG) {
      flags.push({ ...base, reason: 'above_usual', excess: projected - usualCat });
    }
  }
  flags.sort((a, b) => b.excess - a.excess);

  // Lots of small food orders this month.
  const foodIds = new Set(input.categories.filter((c) => c.group === 'Food & Drink').map((c) => c.id));
  const small = input.txns.filter(
    (t) => monthOf(t.date) === month && t.spend && t.categoryId && foodIds.has(t.categoryId) && t.amount <= SMALL_ORDER,
  );

  // Places you're paying a lot more than last month.
  const byMerchant = (m: string) => {
    const out = new Map<string, { name: string; amt: number }>();
    for (const t of input.txns)
      if (monthOf(t.date) === m && t.spend && t.merchantId && !t.isPerson) {
        const x = out.get(t.merchantId) ?? { name: t.merchantName ?? 'Unknown', amt: 0 };
        x.amt += t.amount;
        out.set(t.merchantId, x);
      }
    return out;
  };
  const mNow = byMerchant(month);
  const mPrev = byMerchant(prevMonths[0]!);
  const merchantJumps = [...mNow.entries()]
    .map(([id, x]) => ({ name: x.name, now: x.amt, prev: mPrev.get(id)?.amt ?? 0 }))
    .filter((x) => x.prev > 0 && x.now >= x.prev * 1.5 && x.now - x.prev >= 100_000)
    .sort((a, b) => b.now - b.prev - (a.now - a.prev))
    .slice(0, 3);

  // Spending for other people that stands out inside a category.
  const notable: WhoNotable[] = [];
  for (const g of spendByCategoryWho(input.txns, month, input.categories)) {
    for (const w of g.byWho) {
      if (w.who === 'self' || w.who === 'untagged') continue;
      const pct = Math.round((w.amount * 100) / g.total);
      if (w.amount >= WHO_NOTABLE_MIN && pct >= WHO_NOTABLE_PCT)
        notable.push({ category: g.label, who: w.who, amount: w.amount, categoryTotal: g.total, pct });
    }
  }
  notable.sort((a, b) => b.amount - a.amount);

  const lentOpen = input.lent.filter((d) => d.remaining > 0);
  const budgetAmt = input.budget != null && input.budget > 0 ? input.budget : null;
  return {
    month,
    today,
    daysElapsed: elapsed,
    daysInMonth: days,
    daysLeft,
    money,
    commitments: {
      emis,
      bills,
      subscriptions,
      sips,
      total: commitTotal,
      unknownAmounts: lines.filter((l) => l.amount == null).length,
      lines,
    },
    savingsGoal,
    everyday: {
      usual,
      need: everydayNeed,
      source: everydaySource,
      monthsUsed,
      soFar,
      left: everydayLeft,
      perDayLeft: Math.floor(everydayLeft / daysLeft),
    },
    cushion,
    free,
    repay,
    lent: {
      total: lentOpen.reduce((s, d) => s + d.remaining, 0),
      overdue: lentOpen.filter((d) => d.dueDate != null && d.dueDate < today),
    },
    thisMonth: {
      earned,
      spent,
      emiPaid,
      kept: earned - spent - emiPaid,
      projectedSpend: project(spent, elapsed, days),
    },
    budget: {
      amount: budgetAmt,
      projected: project(spent, elapsed, days),
      perDayLeft: budgetAmt != null ? Math.max(0, Math.floor((budgetAmt - spent) / daysLeft)) : null,
    },
    flags,
    smallFood: { count: small.length, total: small.reduce((s, t) => s + t.amount, 0) },
    merchantJumps,
    forWhom: { byWho: spendByWho(input.txns, month), notable },
  };
}

/** Days between two dates, exported for the screen's "due in N days" lines. */
export const daysUntil = (from: ISODate, to: ISODate) => diffDays(from, to);

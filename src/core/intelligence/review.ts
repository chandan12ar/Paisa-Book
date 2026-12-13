/**
 * Intelligence → Overview maths for any month (this one or one in the past). Pure: plain numbers from ledger
 * rows, so every figure on the Overview is unit-tested.
 *
 *   Left this month = income − spent − EMIs and bills (EMIs already paid + EMIs and bills still due)
 *   Kept (a past month) = income − spent − EMIs paid
 *
 * "Spent" is spending as Home counts it (refunds taken off, EMIs left out unless counted as spending), so
 * EMIs are taken off separately and never twice.
 */
import { daysInMonth, type ISODate } from '../dates';
import type { ObligationType } from '../emi/types';

export interface ReviewTxn {
  id: string;
  date: ISODate;
  /** HH:mm when the bank message carried a time. */
  time?: string | null;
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
  linked?: boolean;
}

export interface MonthFlow {
  month: string;
  /** Income credits (salary and other income). */
  income: number;
  /** Spending, refunds taken off, never below zero. */
  spent: number;
  /** EMI debits that are not counted as spending. */
  emiPaid: number;
  /** income − spent − emiPaid. */
  kept: number;
}

const monthOf = (d: ISODate) => d.slice(0, 7);
const isRefund = (t: Pick<ReviewTxn, 'direction' | 'kind'>) => t.direction === 'credit' && t.kind === 'refund';

export function monthFlow(txns: readonly ReviewTxn[], month: string): MonthFlow {
  let income = 0;
  let spent = 0;
  let refunds = 0;
  let emiPaid = 0;
  for (const t of txns) {
    if (monthOf(t.date) !== month) continue;
    if (t.direction === 'credit' && t.kind === 'income') income += t.amount;
    else if (isRefund(t)) refunds += t.amount;
    else if (t.spend) spent += t.amount;
    else if (t.direction === 'debit' && t.kind === 'emi') emiPaid += t.amount;
  }
  spent = Math.max(0, spent - refunds);
  return { month, income, spent, emiPaid, kept: income - spent - emiPaid };
}

/** An EMI, bill, rent, subscription or SIP instalment due in the month. */
export interface ReviewDue {
  type: ObligationType;
  dueDate: ISODate;
  amount: number | null;
  paid: boolean;
}

export interface LeftThisMonth {
  label: 'Left this month' | 'Kept';
  amount: number;
  income: number;
  spent: number;
  /** EMIs paid plus (this month only) EMIs and bills still to pay. */
  commitments: number;
  emiPaid: number;
  stillDue: number;
  /** Instalments still due with no fixed amount: not counted. */
  unknownDue: number;
}

/**
 * This month: what is left once everything still due is paid. A past month: what was kept. Card bills are
 * left out (the card spending behind them is already in Spent), as in the plan.
 */
export function leftThisMonth(flow: MonthFlow, dues: readonly ReviewDue[], isCurrent: boolean): LeftThisMonth {
  let stillDue = 0;
  let unknownDue = 0;
  if (isCurrent) {
    for (const d of dues) {
      if (d.paid || d.type === 'credit_card' || monthOf(d.dueDate) !== flow.month) continue;
      if (d.amount == null) unknownDue++;
      else stillDue += d.amount;
    }
  }
  const commitments = flow.emiPaid + stillDue;
  return {
    label: isCurrent ? 'Left this month' : 'Kept',
    amount: flow.income - flow.spent - commitments,
    income: flow.income,
    spent: flow.spent,
    commitments,
    emiPaid: flow.emiPaid,
    stillDue,
    unknownDue,
  };
}

const SAVINGS_NAME = /saving|invest|\bsip\b|mutual|stock|ppf|\bnps\b|gold/i;

/** The default Savings / Investment category, or one the owner made whose name says savings or investing. */
export function isSavingsCategory(c: { id: string; name: string }): boolean {
  return c.id === 'cat_savings' || SAVINGS_NAME.test(c.name);
}

export interface InvestedInput {
  month: string;
  txns: readonly ReviewTxn[];
  savingsCategoryIds: ReadonlySet<string>;
  /** Ledger ids of debits that paid a SIP instalment. */
  sipTxnIds: ReadonlySet<string>;
  /** Payments into savings goals (a withdrawal is negative). */
  goalPayments: readonly { date: ISODate; amount: number }[];
}

export interface Invested {
  /** Spending in savings or investment categories, refunds taken off. */
  category: number;
  /** SIP debits not already in a savings category. */
  sips: number;
  /** Net money put into savings goals this month. */
  goals: number;
  total: number;
  /** Share of the month's income, whole percent; null with no income. */
  pctOfIncome: number | null;
}

/** Money put away this month. Each debit counts once, even when it is a SIP in a savings category. */
export function investedThisMonth(i: InvestedInput, income: number): Invested {
  let category = 0;
  let sips = 0;
  for (const t of i.txns) {
    if (monthOf(t.date) !== i.month) continue;
    const inCat = t.categoryId != null && i.savingsCategoryIds.has(t.categoryId);
    if (isRefund(t)) {
      if (inCat) category -= t.amount;
      continue;
    }
    if (t.direction !== 'debit') continue;
    if (inCat && t.spend) category += t.amount;
    else if (i.sipTxnIds.has(t.id)) sips += t.amount;
  }
  category = Math.max(0, category);
  const goals = Math.max(
    0,
    i.goalPayments.filter((p) => monthOf(p.date) === i.month).reduce((s, p) => s + p.amount, 0),
  );
  const total = category + sips + goals;
  return { category, sips, goals, total, pctOfIncome: income > 0 ? Math.round((total * 100) / income) : null };
}

export interface CompareRow {
  key: 'spent' | 'received' | 'kept';
  label: string;
  now: number;
  prev: number;
  delta: number;
  /** Whole percent change; null when last month was zero or below. */
  pct: number | null;
  /** True when the change is good news (spent down, received or kept up). Null when nothing changed. */
  better: boolean | null;
}

/** Month vs the month before: spent, received and kept, with the change. */
export function compareMonths(now: MonthFlow, prev: MonthFlow): CompareRow[] {
  const row = (key: CompareRow['key'], label: string, a: number, b: number, upIsGood: boolean): CompareRow => {
    const delta = a - b;
    return {
      key,
      label,
      now: a,
      prev: b,
      delta,
      pct: b > 0 ? Math.round((delta * 100) / b) : null,
      better: delta === 0 ? null : delta > 0 === upIsGood,
    };
  };
  return [
    row('spent', 'Spent', now.spent, prev.spent, false),
    row('received', 'Received', now.income, prev.income, true),
    row('kept', 'Kept', now.kept, prev.kept, true),
  ];
}

/**
 * Days of the month that have happened: all of them for a past month, up to today for this month, 0 for a
 * month still to come.
 */
export function elapsedDays(month: string, today: ISODate): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = daysInMonth(y, m);
  const now = monthOf(today);
  if (month < now) return days;
  if (month > now) return 0;
  return Math.min(days, Number(today.slice(8, 10)));
}

/** People: what changed hands this month, plus what is still open between you, merged by name. */
export interface PersonRow {
  key: string;
  name: string;
  /** Paid to them this month (UPI to a person). */
  paid: number;
  /** Received from them this month. */
  received: number;
  /** received − paid this month. */
  net: number;
  /** Still owed to you (money lent, not back yet). */
  owesYou: number;
  /** Still owed by you (money borrowed). */
  youOwe: number;
}

export function peopleLedger(
  people: readonly { key: string; name: string; paid: number; received: number }[],
  lends: readonly { person: string; direction: 'out' | 'in'; remaining: number }[],
): PersonRow[] {
  const rows = new Map<string, PersonRow>();
  const keyOf = (name: string) => name.trim().toLowerCase();
  for (const p of people) {
    const k = keyOf(p.name);
    const r = rows.get(k) ?? { key: p.key, name: p.name, paid: 0, received: 0, net: 0, owesYou: 0, youOwe: 0 };
    r.paid += p.paid;
    r.received += p.received;
    rows.set(k, r);
  }
  for (const l of lends) {
    if (l.remaining <= 0 || !l.person.trim()) continue;
    const k = keyOf(l.person);
    const r = rows.get(k) ?? {
      key: `lend:${k}`,
      name: l.person.trim(),
      paid: 0,
      received: 0,
      net: 0,
      owesYou: 0,
      youOwe: 0,
    };
    if (l.direction === 'out') r.owesYou += l.remaining;
    else r.youOwe += l.remaining;
    rows.set(k, r);
  }
  return [...rows.values()]
    .map((r) => ({ ...r, net: r.received - r.paid }))
    .sort(
      (a, b) =>
        b.paid + b.received + b.owesYou + b.youOwe - (a.paid + a.received + a.owesYou + a.youOwe) ||
        a.name.localeCompare(b.name),
    );
}

export interface PayeeRow {
  key: string;
  name: string;
  amount: number;
  count: number;
  /** Average per visit, rounded to the paisa. */
  average: number;
}

/** Top payees with the average per visit, and the one paid most often (ties: the bigger total). */
export function payeeStats(top: readonly { key: string; name: string; amount: number; count: number }[]): {
  rows: PayeeRow[];
  mostOften: PayeeRow | null;
} {
  const rows = top.map((m) => ({ ...m, average: m.count ? Math.round(m.amount / m.count) : 0 }));
  const mostOften =
    rows.length === 0
      ? null
      : rows.reduce((best, r) =>
          r.count > best.count || (r.count === best.count && r.amount > best.amount) ? r : best,
        );
  return { rows, mostOften: mostOften && mostOften.count >= 2 ? mostOften : null };
}

/** Average spending over the months that had any, for the dashed line on the 12-month chart. */
export function averageOfActive(values: readonly number[]): number {
  const v = values.filter((x) => x > 0);
  return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : 0;
}

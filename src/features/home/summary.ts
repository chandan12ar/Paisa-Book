import { addDays, daysInMonth, monthLabel, monthOf } from '../../core/dates';
import type { ISODate } from '../../core/dates';
import { countsAsSpend, type TxnView } from '../../data/repos/transactions';

export interface MonthSummary {
  spent: number;
  received: number;
  /** Spend in the same days of last month (1st to today's day number), for "vs last month". */
  lastMonthToDate: number;
  topCategories: { categoryId: string | null; amount: number }[];
}

/** First day of the month before `date`'s month. */
export function prevMonthStart(date: ISODate): ISODate {
  const [y, m] = date.split('-').map(Number) as [number, number];
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return `${py}-${String(pm).padStart(2, '0')}-01`;
}

/** Pure: totals for `today`'s month from a list that covers last month's start to today. */
export function monthSummary(txns: TxnView[], today: ISODate): MonthSummary {
  const month = monthOf(today);
  const prev = prevMonthStart(today);
  const day = Number(today.slice(8, 10));
  const prevCutoff = addDays(prev, day - 1);
  let spent = 0;
  let received = 0;
  let lastMonthToDate = 0;
  const byCat = new Map<string | null, number>();
  for (const t of txns) {
    if (t.deletedAt) continue;
    const inMonth = monthOf(t.date) === month;
    if (countsAsSpend(t)) {
      if (inMonth) {
        spent += t.amount;
        byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount);
      } else if (monthOf(t.date) === monthOf(prev) && t.date <= prevCutoff) {
        lastMonthToDate += t.amount;
      }
    } else if (inMonth && t.direction === 'credit' && t.kind === 'income') {
      received += t.amount;
    }
  }
  const topCategories = [...byCat.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 3);
  return { spent, received, lastMonthToDate, topCategories };
}

/* ------------------------------------------------------------------------------------------------------------
 * Month-aware Home (Dec 2026 redesign). Pure maths for the month on screen: totals, the comparison with the
 * month before, spend by day and the folded category list for the donut. No React, no database.
 * ---------------------------------------------------------------------------------------------------------- */

/** Last calendar day of a 'YYYY-MM' month as an ISO date. */
export function monthEnd(month: string): ISODate {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return `${month}-${String(daysInMonth(y, m)).padStart(2, '0')}`;
}

/** listTxns filter bounds for a whole month. Dates are 'YYYY-MM-DD' strings compared as text. */
export function monthRange(month: string): { from: ISODate; to: ISODate } {
  return { from: `${month}-01`, to: monthEnd(month) };
}

/** Number of days in a 'YYYY-MM' month. */
export function monthDays(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return daysInMonth(y, m);
}

/**
 * Days of `month` that have started by `today`: all of them for a past month, today's day number for this
 * month and 0 for a month still to come.
 */
export function daysElapsedIn(month: string, today: ISODate): number {
  const current = monthOf(today);
  if (month < current) return monthDays(month);
  if (month > current) return 0;
  return Number(today.slice(8, 10));
}

/** Home's title: the greeting on this month, else the month's name (with the year when it is not this year's). */
export function monthTitle(month: string, today: ISODate, greetingText: string): string {
  const current = monthOf(today);
  if (month === current) return greetingText;
  const [name, year] = monthLabel(month, 'long').split(' ') as [string, string];
  return year === today.slice(0, 4) ? name : `${name} ${year}`;
}

export interface MonthTotals {
  /** Spend that counts (countsAsSpend), in paise. */
  spent: number;
  /** Income credits. */
  received: number;
  /** EMI debits that are not counted as spending (they still leave the account). */
  emiPaid: number;
  /** Entries recorded in the month (not deleted). */
  count: number;
  /** Spend by category, biggest first. null = uncategorised. */
  byCategory: { categoryId: string | null; amount: number }[];
  /** Spend per day: index 0 is the 1st. */
  daily: number[];
}

/** Totals for one month from any list of entries (entries outside the month are ignored). */
export function monthTotals(txns: readonly TxnView[], month: string): MonthTotals {
  const daily = new Array<number>(monthDays(month)).fill(0);
  const byCat = new Map<string | null, number>();
  let spent = 0;
  let received = 0;
  let emiPaid = 0;
  let count = 0;
  for (const t of txns) {
    if (t.deletedAt || monthOf(t.date) !== month) continue;
    count += 1;
    if (countsAsSpend(t)) {
      spent += t.amount;
      byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount);
      const day = Number(t.date.slice(8, 10));
      if (day >= 1 && day <= daily.length) daily[day - 1]! += t.amount;
    } else if (t.direction === 'credit' && t.kind === 'income') {
      received += t.amount;
    } else if (t.direction === 'debit' && t.kind === 'emi' && !t.excludedFromSpend) {
      emiPaid += t.amount;
    }
  }
  const byCategory = [...byCat.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount || String(a.categoryId).localeCompare(String(b.categoryId)));
  return { spent, received, emiPaid, count, byCategory, daily };
}

/**
 * Spend in `month` up to and including day `uptoDay` (null = the whole month). Comparing this month so far
 * with the same days of last month keeps the comparison fair early in the month.
 */
export function spendUpTo(txns: readonly TxnView[], month: string, uptoDay: number | null): number {
  let sum = 0;
  for (const t of txns) {
    if (t.deletedAt || monthOf(t.date) !== month || !countsAsSpend(t)) continue;
    if (uptoDay != null && Number(t.date.slice(8, 10)) > uptoDay) continue;
    sum += t.amount;
  }
  return sum;
}

export interface MonthDelta {
  direction: 'up' | 'down' | 'same';
  /** Whole-number percent change, always ≥ 0 (direction carries the sign). */
  pct: number;
}

/** Change from `previous` to `current`. null when there is nothing to compare with (previous is 0). */
export function monthDelta(current: number, previous: number): MonthDelta | null {
  if (previous <= 0) return null;
  const pct = Math.round((Math.abs(current - previous) / previous) * 100);
  if (pct === 0) return { direction: 'same', pct: 0 };
  return { direction: current > previous ? 'up' : 'down', pct };
}

/** Average spend per day so far, in whole paise. 0 when no day has started. */
export function dailyAverage(spent: number, days: number): number {
  return days > 0 ? Math.round(spent / days) : 0;
}

export interface FoldedCategory {
  key: string;
  /** null for uncategorised and for the folded "Other" row. */
  categoryId: string | null;
  amount: number;
  /** How many categories were folded into this row (only on "Other"). */
  folded?: number;
}

/**
 * Keeps up to `max` rows: when there are more categories, the biggest `max − 1` stay and the rest fold into
 * one "Other" row, so the donut never needs more colours than the palette has.
 */
export function foldCategories(
  byCategory: readonly { categoryId: string | null; amount: number }[],
  max = 6,
): FoldedCategory[] {
  const rows = byCategory
    .filter((c) => c.amount > 0)
    .map((c) => ({ key: c.categoryId ?? 'uncategorised', categoryId: c.categoryId, amount: c.amount }))
    .sort((a, b) => b.amount - a.amount);
  if (rows.length <= max) return rows;
  const keep = rows.slice(0, max - 1);
  const rest = rows.slice(max - 1);
  return [
    ...keep,
    { key: 'other', categoryId: null, amount: rest.reduce((s, r) => s + r.amount, 0), folded: rest.length },
  ];
}

/**
 * What is left of the month's income: received − spent − EMIs already paid − EMIs and bills still due this
 * month (known amounts only). Can be negative.
 */
export function leftThisMonth(input: { received: number; spent: number; emiPaid: number; dueLeft: number }): number {
  return input.received - input.spent - input.emiPaid - input.dueLeft;
}

export interface DueItem {
  id: string;
  obligationId: string;
  name: string;
  dueDate: ISODate;
  amount: number | null;
  accountId?: string | null;
}

/** Sum of the known amounts still due. */
export function dueTotal(items: readonly DueItem[]): number {
  return items.reduce((s, i) => s + (i.amount ?? 0), 0);
}

/** This month's open dues plus the next 7 days (which can run into next month), once each, soonest first. */
export function upcomingDues<T extends DueItem>(thisMonth: readonly T[], next7: readonly T[], limit = 4): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const d of [...thisMonth, ...next7]) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    out.push(d);
  }
  return out.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.name.localeCompare(b.name)).slice(0, limit);
}

export interface HomeMonth extends MonthTotals {
  month: string;
  prevMonth: string;
  daysInMonth: number;
  daysElapsed: number;
  /** spent ÷ days elapsed, in paise. */
  average: number;
  /** Last month's spend to compare with: the same days for this month, the whole month for a past one. */
  prevSpent: number;
  compare: 'same_days' | 'whole_month';
  delta: MonthDelta | null;
}

/** Everything Home shows about a month, from that month's entries and the month before's. */
export function buildHomeMonth(
  txns: readonly TxnView[],
  prevTxns: readonly TxnView[],
  month: string,
  today: ISODate,
): HomeMonth {
  const totals = monthTotals(txns, month);
  const prevMonth = monthOf(prevMonthStart(`${month}-01`));
  const isCurrent = month === monthOf(today);
  const elapsed = daysElapsedIn(month, today);
  const prevSpent = spendUpTo(prevTxns, prevMonth, isCurrent ? elapsed : null);
  return {
    ...totals,
    month,
    prevMonth,
    daysInMonth: monthDays(month),
    daysElapsed: elapsed,
    average: dailyAverage(totals.spent, elapsed),
    prevSpent,
    compare: isCurrent ? 'same_days' : 'whole_month',
    delta: monthDelta(totals.spent, prevSpent),
  };
}

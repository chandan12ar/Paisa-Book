/**
 * Dashboard maths (Dec 2026 redesign). Pure: plain numbers in, plain numbers out, so every figure on the
 * Dashboard is unit-tested. Amounts are in paise. No React, no database.
 */
import { addDays, daysInMonth, monthOf, weekStart } from '../dates';

/** The minimum the Dashboard needs about one entry. `spend` is countsAsSpend, decided by the data layer. */
export interface DashTxn {
  id: string;
  date: string;
  amount: number;
  categoryId: string | null;
  /** Payee or note, whichever names the entry best. null when there is neither. */
  label: string | null;
  spend: boolean;
}

/* ---------------------------------------------------------------------------------------------- pace */

export interface BudgetPace {
  /** Spend per day so far (spent ÷ days elapsed). */
  perDay: number;
  /** Where the month ends if the rest of it goes like the days so far. */
  projected: number;
  /** Share of the budget spent, 0..1+ (can pass 1). null without a budget. */
  usedShare: number | null;
  /** Share of the month gone, 0..1: where spending evenly would put the bar today. */
  evenShare: number;
  /** Budget per day for the days still to come. null without a budget or when the month is over. */
  perDayLeft: number | null;
  /** 'ahead' = spending faster than an even pace; 'behind' = slower; null without a budget. */
  status: 'over' | 'ahead' | 'on_track' | null;
}

/** Paise rounded to whole rupees: per-day figures read better without paise. */
const rupees = (paise: number) => Math.round(paise / 100) * 100;

export function budgetPace(input: {
  spent: number;
  budget: number | null;
  daysElapsed: number;
  daysInMonth: number;
}): BudgetPace {
  const { spent, budget, daysElapsed, daysInMonth: days } = input;
  const perDay = daysElapsed > 0 ? rupees(spent / daysElapsed) : 0;
  const projected = daysElapsed > 0 ? rupees((spent / daysElapsed) * days) : spent;
  const evenShare = days > 0 ? Math.min(1, Math.max(0, daysElapsed / days)) : 0;
  if (budget == null || budget <= 0) {
    return { perDay, projected, usedShare: null, evenShare, perDayLeft: null, status: null };
  }
  const usedShare = spent / budget;
  const daysLeft = days - daysElapsed;
  const perDayLeft = daysLeft > 0 ? Math.max(0, rupees((budget - spent) / daysLeft)) : null;
  const status = spent > budget ? 'over' : usedShare > evenShare + 0.05 ? 'ahead' : 'on_track';
  return { perDay, projected, usedShare, evenShare, perDayLeft, status };
}

/* ---------------------------------------------------------------------------------------------- heat map */

export type HeatLevel = 0 | 1 | 2 | 3 | 4;

/** Shade for each day's spend: 0 = nothing, 1..4 = quarters of the busiest day. */
export function heatLevels(daily: readonly number[]): HeatLevel[] {
  const max = daily.reduce((m, v) => Math.max(m, v), 0);
  return daily.map((v) => {
    if (v <= 0 || max <= 0) return 0;
    const r = v / max;
    return r <= 0.25 ? 1 : r <= 0.5 ? 2 : r <= 0.75 ? 3 : 4;
  });
}

/**
 * Calendar weeks for a 'YYYY-MM' month, Monday first. Each cell is the day number, or null for the blanks
 * before the 1st and after the last day.
 */
export function calendarWeeks(month: string): (number | null)[][] {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const days = daysInMonth(y, m);
  const firstDow = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Mon = 0
  const cells: (number | null)[] = [...new Array<null>(firstDow).fill(null)];
  for (let d = 1; d <= days; d += 1) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/* ---------------------------------------------------------------------------------------------- vs last month */

export interface CategoryChange {
  categoryId: string | null;
  now: number;
  prev: number;
  /** Whole-number percent change; null when last month had nothing to compare with. */
  pct: number | null;
}

/** This month's categories (biggest first) with last month's figure beside each. */
export function categoryChanges(
  now: readonly { categoryId: string | null; amount: number }[],
  prev: readonly { categoryId: string | null; amount: number }[],
  limit = 8,
): CategoryChange[] {
  const prevBy = new Map(prev.map((p) => [p.categoryId, p.amount]));
  return now
    .filter((c) => c.amount > 0)
    .slice()
    .sort((a, b) => b.amount - a.amount)
    .slice(0, limit)
    .map((c) => {
      const p = prevBy.get(c.categoryId) ?? 0;
      return {
        categoryId: c.categoryId,
        now: c.amount,
        prev: p,
        pct: p > 0 ? Math.round(((c.amount - p) / p) * 100) : null,
      };
    });
}

/* ---------------------------------------------------------------------------------------------- insights */

export type InsightCard =
  | { kind: 'biggest'; amount: number; label: string | null; categoryId: string | null; date: string; id: string }
  | { kind: 'top_day'; date: string; amount: number; count: number }
  | { kind: 'group'; key: string; title: string; amount: number; count: number; share: number }
  | { kind: 'week'; thisWeek: number; lastWeek: number; pct: number | null }
  | { kind: 'no_spend'; days: number; streak: number }
  | { kind: 'repeated'; label: string; count: number; amount: number };

/** A named group of categories to total together (e.g. every category whose name says food). */
export interface CategoryGroup {
  key: string;
  title: string;
  categoryIds: ReadonlySet<string>;
}

/**
 * Builds groups from category names: Food (names with "food"), and Subscriptions (names with
 * "subscription", "subs" or "tech"). A group needs at least one category to exist.
 */
export function defaultGroups(categories: readonly { id: string; name: string }[]): CategoryGroup[] {
  const pick = (re: RegExp) => new Set(categories.filter((c) => re.test(c.name)).map((c) => c.id));
  const groups: CategoryGroup[] = [];
  const food = pick(/\bfood\b|dining|groceries/i);
  if (food.size) groups.push({ key: 'food', title: 'All food', categoryIds: food });
  const subs = pick(/subscription|\bsubs\b|\btech\b/i);
  if (subs.size) groups.push({ key: 'subs', title: 'Subscriptions and tech', categoryIds: subs });
  return groups;
}

/**
 * The insight cards for a month. Every card is a fact from the month's own entries; a card that would say
 * nothing (no spending, no repeat) is left out. `today` decides the week comparison and the no-spend streak
 * for the current month; for a past month the whole month counts.
 */
export function monthInsightCards(input: {
  txns: readonly DashTxn[];
  month: string;
  today: string;
  groups?: readonly CategoryGroup[];
}): InsightCard[] {
  const { month, today, groups = [] } = input;
  const spend = input.txns.filter((t) => t.spend && monthOf(t.date) === month);
  const cards: InsightCard[] = [];
  if (spend.length === 0) return cards;
  const total = spend.reduce((s, t) => s + t.amount, 0);

  // Biggest single expense.
  const biggest = spend.reduce((b, t) => (t.amount > b.amount ? t : b));
  cards.push({
    kind: 'biggest',
    amount: biggest.amount,
    label: biggest.label,
    categoryId: biggest.categoryId,
    date: biggest.date,
    id: biggest.id,
  });

  // Most expensive day.
  const byDay = new Map<string, { amount: number; count: number }>();
  for (const t of spend) {
    const d = byDay.get(t.date) ?? { amount: 0, count: 0 };
    d.amount += t.amount;
    d.count += 1;
    byDay.set(t.date, d);
  }
  const [topDate, top] = [...byDay.entries()].sort((a, b) => b[1].amount - a[1].amount || a[0].localeCompare(b[0]))[0]!;
  cards.push({ kind: 'top_day', date: topDate, amount: top.amount, count: top.count });

  // Category groups (all food together, subscriptions).
  for (const g of groups) {
    const rows = spend.filter((t) => t.categoryId != null && g.categoryIds.has(t.categoryId));
    if (!rows.length) continue;
    const amount = rows.reduce((s, t) => s + t.amount, 0);
    cards.push({ kind: 'group', key: g.key, title: g.title, amount, count: rows.length, share: amount / total });
  }

  // This week vs last week (Monday weeks), only while the month is the current one.
  const isCurrent = monthOf(today) === month;
  if (isCurrent) {
    const thisStart = weekStart(today);
    const lastStart = addDays(thisStart, -7);
    const sumRange = (from: string, to: string) =>
      input.txns.filter((t) => t.spend && t.date >= from && t.date <= to).reduce((s, t) => s + t.amount, 0);
    const thisWeek = sumRange(thisStart, today);
    const lastWeek = sumRange(lastStart, addDays(thisStart, -1));
    if (thisWeek > 0 || lastWeek > 0) {
      cards.push({
        kind: 'week',
        thisWeek,
        lastWeek,
        pct: lastWeek > 0 ? Math.round(((thisWeek - lastWeek) / lastWeek) * 100) : null,
      });
    }
  }

  // No-spend days so far, and the current run of them ending today (or at month end).
  const [y, m] = month.split('-').map(Number) as [number, number];
  const lastDay = isCurrent ? Number(today.slice(8, 10)) : month < monthOf(today) ? daysInMonth(y, m) : 0;
  let noSpend = 0;
  let streak = 0;
  for (let d = 1; d <= lastDay; d += 1) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    if (byDay.has(date)) streak = 0;
    else {
      noSpend += 1;
      streak += 1;
    }
  }
  if (noSpend > 0) cards.push({ kind: 'no_spend', days: noSpend, streak });

  // Most repeated payee or note.
  const byLabel = new Map<string, { label: string; count: number; amount: number }>();
  for (const t of spend) {
    if (!t.label) continue;
    const key = t.label.trim().toLowerCase();
    if (!key) continue;
    const r = byLabel.get(key) ?? { label: t.label.trim(), count: 0, amount: 0 };
    r.count += 1;
    r.amount += t.amount;
    byLabel.set(key, r);
  }
  const rep = [...byLabel.values()].sort((a, b) => b.count - a.count || b.amount - a.amount)[0];
  if (rep && rep.count >= 2) cards.push({ kind: 'repeated', label: rep.label, count: rep.count, amount: rep.amount });

  return cards;
}

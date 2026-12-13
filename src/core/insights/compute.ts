/**
 * Insights maths (CLAUDE.md §11). Pure: takes ledger rows and returns plain numbers, so every figure on the
 * Insights screen is unit-tested against the same totals Home uses.
 */
import { daysInMonth } from '../dates';
import { addMonths } from '../emi/schedule';
import type { ForWhom } from '../quicktag/for-whom';
import { spendByWho, type WhoShare } from './for-whom';

export interface InsightTxn {
  date: string;
  amount: number;
  direction: 'debit' | 'credit';
  kind: string;
  categoryId: string | null;
  merchantId: string | null;
  merchantName: string | null;
  isPerson: boolean | null;
  spend: boolean; // countsAsSpend, decided by the data layer
  /** Who the payment was for (Quick tag); null or missing = not tagged. */
  forWhom?: ForWhom | null;
}

export interface Share {
  key: string;
  amount: number;
  count: number;
  prev: number;
}

export interface MonthInsights {
  month: string;
  spent: number;
  earned: number;
  kept: number;
  byCategory: Share[];
  /** Spending (refunds taken off) and income for each of the last trendMonths months, oldest first. */
  trend: { month: string; spent: number; earned: number }[];
  /** Spending for each day of the month: index 0 is the 1st. Refunds come off their own day. */
  byDay: number[];
  topMerchants: { key: string; name: string; amount: number; count: number }[];
  people: { key: string; name: string; paid: number; received: number }[];
  weekday: number[]; // Mon..Sun spend
  biggest: InsightTxn | null;
  /** This month's spending split by who it was for (Self, Family, Friends, Other, not tagged). */
  byWho: WhoShare[];
}

const INCOME_KINDS = new Set(['income']);

/** A refund lowers spending in its month (and its category) instead of counting as money earned (CLAUDE.md §8.6). */
function isRefund(t: InsightTxn): boolean {
  return t.direction === 'credit' && t.kind === 'refund';
}

function weekdayIndex(date: string): number {
  const d = new Date(`${date}T00:00:00Z`).getUTCDay(); // Sun = 0
  return (d + 6) % 7; // Mon = 0
}

export function monthInsights(txns: readonly InsightTxn[], month: string, trendMonths = 6): MonthInsights {
  const prevMonth = addMonths(month, -1);
  const cats = new Map<string, Share>();
  const merchants = new Map<string, { key: string; name: string; amount: number; count: number }>();
  const people = new Map<string, { key: string; name: string; paid: number; received: number }>();
  const trend = new Map<string, number>();
  const trendEarned = new Map<string, number>();
  for (let i = trendMonths - 1; i >= 0; i--) {
    trend.set(addMonths(month, -i), 0);
    trendEarned.set(addMonths(month, -i), 0);
  }
  const [yy, mm1] = month.split('-').map(Number) as [number, number];
  const byDay: number[] = new Array(daysInMonth(yy, mm1)).fill(0);
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  let spent = 0;
  let earned = 0;
  let biggest: InsightTxn | null = null;
  let refunds = 0;
  const trendRefunds = new Map<string, number>();

  for (const t of txns) {
    const m = t.date.slice(0, 7);
    if (isRefund(t)) {
      // Subtracted after the loop, so the order of rows doesn't matter.
      if (trend.has(m)) trendRefunds.set(m, (trendRefunds.get(m) ?? 0) + t.amount);
      if (m === month) {
        refunds += t.amount;
        const di = Number(t.date.slice(8, 10)) - 1;
        if (di >= 0 && di < byDay.length) byDay[di] = byDay[di]! - t.amount;
        const k = t.categoryId ?? 'none';
        const c = cats.get(k) ?? { key: k, amount: 0, count: 0, prev: 0 };
        c.amount -= t.amount;
        cats.set(k, c);
      }
      continue;
    }
    if (t.spend && trend.has(m)) trend.set(m, trend.get(m)! + t.amount);
    if (t.direction === 'credit' && INCOME_KINDS.has(t.kind) && trendEarned.has(m))
      trendEarned.set(m, trendEarned.get(m)! + t.amount);
    if (t.spend && m === prevMonth) {
      const k = t.categoryId ?? 'none';
      const c = cats.get(k) ?? { key: k, amount: 0, count: 0, prev: 0 };
      c.prev += t.amount;
      cats.set(k, c);
    }
    if (m !== month) continue;
    if (t.direction === 'credit' && INCOME_KINDS.has(t.kind)) earned += t.amount;
    if (t.isPerson && t.merchantId && (t.spend || t.direction === 'credit')) {
      const p = people.get(t.merchantId) ?? {
        key: t.merchantId,
        name: t.merchantName ?? 'Someone',
        paid: 0,
        received: 0,
      };
      if (t.direction === 'debit') p.paid += t.amount;
      else p.received += t.amount;
      people.set(t.merchantId, p);
    }
    if (!t.spend) continue;
    spent += t.amount;
    weekday[weekdayIndex(t.date)]! += t.amount;
    const day = Number(t.date.slice(8, 10)) - 1;
    if (day >= 0 && day < byDay.length) byDay[day]! += t.amount;
    if (!biggest || t.amount > biggest.amount) biggest = t;
    const k = t.categoryId ?? 'none';
    const c = cats.get(k) ?? { key: k, amount: 0, count: 0, prev: 0 };
    c.amount += t.amount;
    c.count++;
    cats.set(k, c);
    if (t.merchantId && !t.isPerson) {
      const mm = merchants.get(t.merchantId) ?? {
        key: t.merchantId,
        name: t.merchantName ?? 'Unknown',
        amount: 0,
        count: 0,
      };
      mm.amount += t.amount;
      mm.count++;
      merchants.set(t.merchantId, mm);
    }
  }

  spent = Math.max(0, spent - refunds);
  for (const [m, r] of trendRefunds) trend.set(m, Math.max(0, trend.get(m)! - r));

  return {
    month,
    spent,
    earned,
    kept: earned - spent,
    byCategory: [...cats.values()].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount),
    trend: [...trend.entries()].map(([month, spent]) => ({ month, spent, earned: trendEarned.get(month) ?? 0 })),
    byDay: byDay.map((v) => Math.max(0, v)),
    topMerchants: [...merchants.values()].sort((a, b) => b.amount - a.amount).slice(0, 10),
    people: [...people.values()].sort((a, b) => b.paid + b.received - (a.paid + a.received)).slice(0, 8),
    weekday,
    biggest,
    byWho: spendByWho(txns, month),
  };
}

/** Change vs last month as a whole percent; null when last month had nothing to compare. */
export function changePct(now: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((now - prev) / prev) * 100);
}

export function yearlyCost(amount: number, perYear = 12): number {
  return amount * perYear;
}

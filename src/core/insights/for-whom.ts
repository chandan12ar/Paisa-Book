/**
 * "For whom" figures: how a month's spending splits between Self, Family, Friends, Other and not tagged,
 * and the same split inside each category (Food – Self / Family / Friends count as one "Food").
 * Refunds come off the person (and category) they were tagged for, like everywhere else: the data layer
 * copies the payment's "for whom" onto a refund matched to it, so it lands in the same bucket.
 */
import { baseLabel, categoryBase, type ForWhom } from '../quicktag/for-whom';

export type WhoKey = ForWhom | 'untagged';
export const WHO_ORDER: readonly WhoKey[] = ['self', 'family', 'friends', 'other', 'untagged'];

export interface WhoRow {
  date: string;
  amount: number;
  direction: 'debit' | 'credit';
  kind: string;
  categoryId: string | null;
  forWhom?: ForWhom | null;
  /** countsAsSpend, decided by the data layer. */
  spend: boolean;
}

export interface WhoShare {
  who: WhoKey;
  amount: number;
  count: number;
}

export interface CategoryWho {
  /** Category base key ("food" for the three food categories, otherwise the category name). */
  key: string;
  label: string;
  total: number;
  byWho: WhoShare[];
}

function signed(t: WhoRow): number {
  if (t.direction === 'credit' && t.kind === 'refund') return -t.amount;
  return t.spend ? t.amount : 0;
}

type Bucket = { amount: number; count: number };

/**
 * Buckets to show, in order. A bucket can go below zero (a refund whose payment was tagged for someone else,
 * or was in an earlier month): it is left out of the list here, which is for display, but still counts in
 * the totals (see netTotal), so a refund always lowers the total.
 */
function toShares(m: Map<WhoKey, Bucket>): WhoShare[] {
  return WHO_ORDER.flatMap((who) => {
    const x = m.get(who);
    return x && x.amount > 0 ? [{ who, amount: x.amount, count: x.count }] : [];
  });
}

/** Net total of every bucket, negative ones included (refunds come off the total). */
function netTotal(m: Map<WhoKey, Bucket>): number {
  let s = 0;
  for (const x of m.values()) s += x.amount;
  return s;
}

export function spendByWho(rows: readonly WhoRow[], month: string): WhoShare[] {
  return whoBuckets(rows, month).shares;
}

/** This month's split by who it was for, plus the net total (refunds included, even unmatched ones). */
export function whoBuckets(rows: readonly WhoRow[], month: string): { shares: WhoShare[]; total: number } {
  const m = new Map<WhoKey, Bucket>();
  for (const t of rows) {
    if (t.date.slice(0, 7) !== month) continue;
    const v = signed(t);
    if (!v) continue;
    const k: WhoKey = t.forWhom ?? 'untagged';
    const x = m.get(k) ?? { amount: 0, count: 0 };
    x.amount += v;
    if (v > 0) x.count++;
    m.set(k, x);
  }
  return { shares: toShares(m), total: netTotal(m) };
}

export function spendByCategoryWho(
  rows: readonly WhoRow[],
  month: string,
  cats: readonly { id: string; name: string }[],
): CategoryWho[] {
  const catById = new Map(cats.map((c) => [c.id, c]));
  const groups = new Map<string, { label: string; who: Map<WhoKey, Bucket> }>();
  for (const t of rows) {
    if (t.date.slice(0, 7) !== month || !t.categoryId) continue;
    const c = catById.get(t.categoryId);
    if (!c) continue;
    const v = signed(t);
    if (!v) continue;
    const key = categoryBase(c.name);
    const g = groups.get(key) ?? { label: baseLabel(c.name), who: new Map() };
    const k: WhoKey = t.forWhom ?? 'untagged';
    const x = g.who.get(k) ?? { amount: 0, count: 0 };
    x.amount += v;
    if (v > 0) x.count++;
    g.who.set(k, x);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      // The total keeps negative buckets (a refund still lowers the category); byWho is for display.
      return { key, label: g.label, total: netTotal(g.who), byWho: toShares(g.who) };
    })
    .filter((g) => g.total > 0)
    .sort((a, b) => b.total - a.total);
}

/** True once anything this month carries a "for whom", so screens can skip an all-"not tagged" card. */
export function anyTagged(shares: readonly WhoShare[]): boolean {
  return shares.some((s) => s.who !== 'untagged');
}

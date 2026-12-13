/**
 * "For whom" figures: how a month's spending splits between Self, Family, Friends, Other and not tagged,
 * and the same split inside each category (Food – Self / Family / Friends count as one "Food").
 * Refunds come off the person (and category) they were tagged for, like everywhere else.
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

function toShares(m: Map<WhoKey, { amount: number; count: number }>): WhoShare[] {
  return WHO_ORDER.flatMap((who) => {
    const x = m.get(who);
    return x && x.amount > 0 ? [{ who, amount: x.amount, count: x.count }] : [];
  });
}

export function spendByWho(rows: readonly WhoRow[], month: string): WhoShare[] {
  const m = new Map<WhoKey, { amount: number; count: number }>();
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
  return toShares(m);
}

export function spendByCategoryWho(
  rows: readonly WhoRow[],
  month: string,
  cats: readonly { id: string; name: string }[],
): CategoryWho[] {
  const catById = new Map(cats.map((c) => [c.id, c]));
  const groups = new Map<string, { label: string; who: Map<WhoKey, { amount: number; count: number }> }>();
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
      const byWho = toShares(g.who);
      return { key, label: g.label, total: byWho.reduce((s, w) => s + w.amount, 0), byWho };
    })
    .filter((g) => g.total > 0)
    .sort((a, b) => b.total - a.total);
}

/** True once anything this month carries a "for whom", so screens can skip an all-"not tagged" card. */
export function anyTagged(shares: readonly WhoShare[]): boolean {
  return shares.some((s) => s.who !== 'untagged');
}

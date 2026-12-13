import { addDays, type ISODate } from '../../core/dates';
import { countsAsSpend, type TxnView } from '../../data/repos/transactions';

export interface WeekSummary {
  from: ISODate;
  to: ISODate;
  spent: number;
  prevSpent: number;
  received: number;
  count: number;
  biggest: TxnView | null;
  byCategory: { categoryId: string | null; amount: number }[];
  byDay: { date: ISODate; amount: number }[];
}

/** Pure: the 7 days ending `to` (inclusive) against the 7 before. `txns` must cover 14 days. */
export function weekSummary(txns: TxnView[], to: ISODate): WeekSummary {
  const from = addDays(to, -6);
  const prevFrom = addDays(to, -13);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const byDay = new Map(days.map((d) => [d, 0]));
  const byCat = new Map<string | null, number>();
  let spent = 0;
  let prevSpent = 0;
  let received = 0;
  let count = 0;
  let biggest: TxnView | null = null;
  for (const t of txns) {
    if (t.deletedAt || t.date > to || t.date < prevFrom) continue;
    const thisWeek = t.date >= from;
    if (countsAsSpend(t)) {
      if (thisWeek) {
        spent += t.amount;
        count++;
        byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
        byCat.set(t.categoryId, (byCat.get(t.categoryId) ?? 0) + t.amount);
        if (!biggest || t.amount > biggest.amount) biggest = t;
      } else prevSpent += t.amount;
    } else if (thisWeek && t.direction === 'credit' && t.kind === 'income') received += t.amount;
  }
  return {
    from,
    to,
    spent,
    prevSpent,
    received,
    count,
    biggest,
    byCategory: [...byCat.entries()]
      .map(([categoryId, amount]) => ({ categoryId, amount }))
      .sort((a, b) => b.amount - a.amount),
    byDay: days.map((date) => ({ date, amount: byDay.get(date) ?? 0 })),
  };
}

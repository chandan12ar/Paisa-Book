import { addDays, monthOf } from '../../core/dates';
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

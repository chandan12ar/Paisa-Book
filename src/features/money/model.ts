import type { ISODate } from '../../core/dates';

export interface LendLike {
  direction: 'out' | 'in';
  amount: number;
  repaid: number;
  dueDate: string | null;
  settledAt: string | null;
}

export type LendStatus = 'settled' | 'overdue' | 'open';

export function lendStatus(l: LendLike, today: ISODate): LendStatus {
  if (l.settledAt || l.repaid >= l.amount) return 'settled';
  if (l.dueDate && l.dueDate < today) return 'overdue';
  return 'open';
}

export function lendLeft(l: LendLike): number {
  return Math.max(0, l.amount - l.repaid);
}

/** Totals over open entries: what others owe you, what you owe, and how many are past their date. */
export function lendSummary(
  list: readonly LendLike[],
  today: ISODate,
): { owedToYou: number; youOwe: number; overdue: number; open: number } {
  let owedToYou = 0;
  let youOwe = 0;
  let overdue = 0;
  let open = 0;
  for (const l of list) {
    const s = lendStatus(l, today);
    if (s === 'settled') continue;
    open++;
    if (s === 'overdue') overdue++;
    if (l.direction === 'out') owedToYou += lendLeft(l);
    else youOwe += lendLeft(l);
  }
  return { owedToYou, youOwe, overdue, open };
}

/** Per month needed to reach a goal by its date (null when there is no date or it is reached). */
export function goalPerMonth(target: number, saved: number, dueDate: string | null, today: ISODate): number | null {
  const left = target - saved;
  if (left <= 0 || !dueDate) return null;
  const months =
    (Number(dueDate.slice(0, 4)) - Number(today.slice(0, 4))) * 12 +
    (Number(dueDate.slice(5, 7)) - Number(today.slice(5, 7))) +
    1;
  return Math.ceil(left / Math.max(1, months));
}

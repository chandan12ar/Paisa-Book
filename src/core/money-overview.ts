/**
 * The Money tab's figures: what others owe you, what you owe, what is overdue, one row per open entry,
 * and this month's income. Pure, no React or Expo: amounts are integer paise, dates ISO (YYYY-MM-DD, IST).
 */
import type { ISODate } from './dates';

export interface LendInput {
  id: string;
  person: string;
  /** 'out': you lent it (they owe you). 'in': you borrowed it (you owe them). */
  direction: 'out' | 'in';
  amount: number;
  repaid: number;
  dueDate: string | null;
  settledAt: string | null;
}

export interface MoneyPerson {
  id: string;
  person: string;
  direction: 'out' | 'in';
  /** The amount lent or borrowed. */
  lent: number;
  /** Paid back so far, never more than `lent`. */
  returned: number;
  /** Still to be paid back. */
  outstanding: number;
  /** returned / lent, 0 to 1. */
  progress: number;
  dueDate: string | null;
  /** Has a due date, that date is before today, and something is still outstanding. */
  overdue: boolean;
}

export interface MoneyOverview {
  /** Outstanding on open entries you lent out. */
  youGet: number;
  /** Outstanding on open entries you borrowed. */
  youOwe: number;
  /** Outstanding on entries you lent out whose due date has passed. No due date is never overdue. */
  overdue: number;
  /** How many entries make up `overdue`. */
  overdueCount: number;
  /** Outstanding on borrowed entries whose due date has passed (shown per row, not in `overdue`). */
  youOweOverdue: number;
  /** Open entries: overdue first, then soonest due date, then the largest amount left. */
  people: MoneyPerson[];
  settledCount: number;
}

function isOpen(l: LendInput): boolean {
  return !l.settledAt && l.repaid < l.amount;
}

export function moneyOverview(lends: readonly LendInput[], today: ISODate): MoneyOverview {
  let youGet = 0;
  let youOwe = 0;
  let overdue = 0;
  let overdueCount = 0;
  let youOweOverdue = 0;
  let settledCount = 0;
  const people: MoneyPerson[] = [];
  for (const l of lends) {
    if (!isOpen(l)) {
      settledCount++;
      continue;
    }
    const returned = Math.min(l.amount, Math.max(0, l.repaid));
    const outstanding = l.amount - returned;
    const late = !!l.dueDate && l.dueDate < today && outstanding > 0;
    if (l.direction === 'out') {
      youGet += outstanding;
      if (late) {
        overdue += outstanding;
        overdueCount++;
      }
    } else {
      youOwe += outstanding;
      if (late) youOweOverdue += outstanding;
    }
    people.push({
      id: l.id,
      person: l.person,
      direction: l.direction,
      lent: l.amount,
      returned,
      outstanding,
      progress: l.amount > 0 ? returned / l.amount : 0,
      dueDate: l.dueDate,
      overdue: late,
    });
  }
  people.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) ||
      (a.dueDate ?? '9999-12-31').localeCompare(b.dueDate ?? '9999-12-31') ||
      b.outstanding - a.outstanding,
  );
  return { youGet, youOwe, overdue, overdueCount, youOweOverdue, people, settledCount };
}

export interface IncomeTxnInput {
  id: string;
  date: string;
  amount: number;
  direction: 'debit' | 'credit';
  kind: string;
  deletedAt: string | null;
  merchantName: string | null;
  merchantRaw: string | null;
  note: string | null;
}

export interface IncomeEntry {
  id: string;
  date: string;
  name: string;
  amount: number;
}

/** Income received in `today`'s month: credits of kind income, newest first. Same rule as Home's "received". */
export function incomeThisMonth(
  txns: readonly IncomeTxnInput[],
  today: ISODate,
): { total: number; entries: IncomeEntry[] } {
  const month = today.slice(0, 7);
  const entries = txns
    .filter((t) => !t.deletedAt && t.direction === 'credit' && t.kind === 'income' && t.date.slice(0, 7) === month)
    .map((t) => ({
      id: t.id,
      date: t.date,
      name: t.merchantName?.trim() || t.merchantRaw?.trim() || t.note?.trim() || 'Income',
      amount: t.amount,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
  return { total: entries.reduce((s, e) => s + e.amount, 0), entries };
}

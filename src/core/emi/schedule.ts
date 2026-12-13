/** Instalment schedule (CLAUDE.md §10.2). Pure. */
import { addDays, daysInMonth, type ISODate } from '../dates';
import type { InstalmentCore, InstalmentStatus, ObligationCore } from './types';

/** Due date in a month: dueDay clamped to the month's length (31 → 28/29 in Feb, 30 in Apr). */
export function dueDateFor(dueDay: number, month: string): ISODate {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = Math.min(Math.max(1, dueDay), daysInMonth(y, m));
  return `${month}-${String(d).padStart(2, '0')}`;
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + n;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

export function monthDiff(a: string, b: string): number {
  const [ay, am] = a.split('-').map(Number) as [number, number];
  const [by, bm] = b.split('-').map(Number) as [number, number];
  return by * 12 + bm - (ay * 12 + am);
}

/**
 * Due dates an obligation should have, from its start month up to the earliest of:
 * its end date, its total instalments, and `today + 12 months`.
 */
export function scheduleDueDates(
  o: Pick<ObligationCore, 'dueDay' | 'startDate' | 'endDate' | 'totalInstalments'>,
  today: ISODate,
): ISODate[] {
  const start = o.startDate.slice(0, 7);
  let last = addMonths(today.slice(0, 7), 12);
  if (o.endDate && o.endDate.slice(0, 7) < last) last = o.endDate.slice(0, 7);
  if (o.totalInstalments != null) {
    const byCount = addMonths(start, o.totalInstalments - 1);
    if (byCount < last) last = byCount;
  }
  const out: ISODate[] = [];
  for (let m = start; m <= last; m = addMonths(m, 1)) {
    const due = dueDateFor(o.dueDay, m);
    if (o.endDate && due > o.endDate) break;
    out.push(due);
  }
  return out;
}

/** Instalments still missing for an obligation. Idempotent: existing due dates are skipped. */
export function missingInstalments(
  o: ObligationCore,
  existing: Iterable<ISODate>,
  today: ISODate,
): { dueDate: ISODate; amount: number | null }[] {
  const have = new Set(existing);
  return scheduleDueDates(o, today)
    .filter((d) => !have.has(d))
    .map((dueDate) => ({ dueDate, amount: o.amount }));
}

/**
 * Time-driven status moves: upcoming → due on the due date; upcoming/due → missed once
 * dueDate + graceDays has passed with no match. Paid, double-debited and skipped never move here.
 */
export function timeStatus(
  i: Pick<InstalmentCore, 'dueDate' | 'status'>,
  graceDays: number,
  today: ISODate,
): InstalmentStatus {
  if (i.status !== 'upcoming' && i.status !== 'due') return i.status;
  if (today > addDays(i.dueDate, graceDays)) return 'missed';
  if (today >= i.dueDate) return 'due';
  return 'upcoming';
}

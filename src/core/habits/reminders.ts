import { diffDays, type ISODate } from '../dates';

export interface DueLike {
  id: string;
  dueDate: ISODate;
  name: string;
}

export type Reminder<T extends DueLike> = T & { daysLeft: number };

/** Open dues that are overdue or due within `windowDays`, overdue first, then soonest. */
export function dueReminders<T extends DueLike>(dues: readonly T[], today: ISODate, windowDays = 7): Reminder<T>[] {
  const seen = new Set<string>();
  const out: Reminder<T>[] = [];
  for (const d of dues) {
    if (seen.has(d.id)) continue;
    seen.add(d.id);
    const daysLeft = diffDays(today, d.dueDate);
    if (daysLeft > windowDays) continue;
    out.push({ ...d, daysLeft });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

/** "Due today", "Due tomorrow", "3 days left", "Overdue by 2 days". */
export function daysLeftLabel(daysLeft: number): string {
  if (daysLeft === 0) return 'Due today';
  if (daysLeft === 1) return 'Due tomorrow';
  if (daysLeft > 1) return `${daysLeft} days left`;
  const late = -daysLeft;
  return late === 1 ? 'Overdue by 1 day' : `Overdue by ${late} days`;
}

/** How loud a reminder is: overdue, due within 3 days, or later this week. */
export function reminderLevel(daysLeft: number): 'overdue' | 'soon' | 'later' {
  if (daysLeft < 0) return 'overdue';
  return daysLeft <= 3 ? 'soon' : 'later';
}

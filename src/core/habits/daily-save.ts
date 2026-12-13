import { addDays, type ISODate } from '../dates';

/** The daily saving habit: a target per day and what was put aside on each day (paise). */
export interface DailySave {
  target: number;
  days: Record<ISODate, number>;
}

export const DEFAULT_DAILY_TARGET = 100_00; // ₹100
/** Days kept; older ones are dropped when saving. */
export const KEEP_DAYS = 400;

export function cleanDailySave(raw: unknown): DailySave {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<DailySave>;
  const target =
    typeof r.target === 'number' && Number.isFinite(r.target) && r.target > 0
      ? Math.round(r.target)
      : DEFAULT_DAILY_TARGET;
  const days: Record<ISODate, number> = {};
  if (r.days && typeof r.days === 'object')
    for (const [k, v] of Object.entries(r.days))
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v > 0)
        days[k] = Math.round(v);
  return { target, days };
}

/** Days in a row with something saved, ending today, or yesterday while today is still open. */
export function currentStreak(days: Record<ISODate, number>, today: ISODate): number {
  let d = (days[today] ?? 0) > 0 ? today : addDays(today, -1);
  let n = 0;
  while ((days[d] ?? 0) > 0) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** The longest run of days in a row ever recorded. */
export function bestStreak(days: Record<ISODate, number>): number {
  const dates = Object.keys(days)
    .filter((k) => (days[k] ?? 0) > 0)
    .sort();
  let best = 0;
  let run = 0;
  let prev: ISODate | null = null;
  for (const d of dates) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

export function savedInMonth(days: Record<ISODate, number>, month: string): number {
  let s = 0;
  for (const [d, v] of Object.entries(days)) if (d.startsWith(month)) s += v;
  return s;
}

/** The last `n` days, oldest first, with what was saved on each. */
export function lastDays(days: Record<ISODate, number>, today: ISODate, n = 7): { date: ISODate; amount: number }[] {
  const out: { date: ISODate; amount: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const date = addDays(today, -i);
    out.push({ date, amount: days[date] ?? 0 });
  }
  return out;
}

/** Records (or replaces) a day's saving; 0 clears it. Keeps only the last KEEP_DAYS days. */
export function recordSave(s: DailySave, date: ISODate, amount: number, today: ISODate): DailySave {
  const days = { ...s.days };
  if (amount > 0) days[date] = Math.round(amount);
  else delete days[date];
  const cutoff = addDays(today, -KEEP_DAYS);
  for (const k of Object.keys(days)) if (k < cutoff) delete days[k];
  return { ...s, days };
}

const LINES = [
  'Small coins fill a big jar.',
  'Every rupee you keep today works for you tomorrow.',
  'A little, every day, beats a lot, once in a while.',
  'Future you says thank you.',
  'Saving is a habit. Today counts.',
  'Pay yourself first, even if it is small.',
  'One day at a time builds the cushion.',
];

/** A motivation line that changes once a day. */
export function lineFor(today: ISODate): string {
  const n = Number(today.replace(/-/g, ''));
  return LINES[n % LINES.length]!;
}

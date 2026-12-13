/**
 * Business-date helpers in Asia/Kolkata (UTC+05:30, no DST).
 * Business dates are 'YYYY-MM-DD' strings; timestamps are ISO UTC strings.
 */
const IST_OFFSET_MIN = 330;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type ISODate = string; // YYYY-MM-DD

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

/** Wall-clock parts of an instant in IST. */
export function istParts(d: Date): { y: number; m: number; d: number; hh: number; mm: number; dow: number } {
  const t = new Date(d.getTime() + IST_OFFSET_MIN * 60_000);
  return {
    y: t.getUTCFullYear(),
    m: t.getUTCMonth() + 1,
    d: t.getUTCDate(),
    hh: t.getUTCHours(),
    mm: t.getUTCMinutes(),
    dow: t.getUTCDay(),
  };
}

export function toISODate(d: Date): ISODate {
  const p = istParts(d);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function toTimeHHmm(d: Date): string {
  const p = istParts(d);
  return `${pad(p.hh)}:${pad(p.mm)}`;
}

export function todayIST(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function isValidISODate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  if (m < 1 || m > 12) return false;
  return d >= 1 && d <= daysInMonth(y, m);
}

export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Midnight IST of a business date, as a Date. */
export function istMidnight(date: ISODate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MIN * 60_000);
}

export function addDays(date: ISODate, days: number): ISODate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from a to b (b − a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((istMidnight(b).getTime() - istMidnight(a).getTime()) / 86_400_000);
}

/** 'YYYY-MM' of a business date. */
export function monthOf(date: ISODate): string {
  return date.slice(0, 7);
}

/** "6 Dec 2026" */
export function formatDate(date: ISODate): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "6 Dec" (year omitted) */
export function formatDateShort(date: ISODate): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${d} ${MONTHS[m - 1]}`;
}

/** Monday-start week: returns the Monday of the week containing date. */
export function weekStart(date: ISODate): ISODate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sun
  const back = (dow + 6) % 7;
  return addDays(date, -back);
}

export const MONTH_ABBR = MONTHS;

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "December 2026" (long), "Dec 2026" (short) or "Dec" (abbr) for a YYYY-MM month. */
export function monthLabel(month: string, style: 'long' | 'short' | 'abbr' = 'long'): string {
  const y = month.slice(0, 4);
  const m = Number(month.slice(5, 7)) - 1;
  if (style === 'abbr') return MONTHS[m] ?? month;
  return `${(style === 'long' ? MONTHS_LONG : MONTHS)[m] ?? month} ${y}`;
}

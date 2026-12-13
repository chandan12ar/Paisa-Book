/**
 * Activity search language (CLAUDE.md §11): free text plus
 * `>2000`, `<500`, `last month`, `this month`, `this week`, `last week`, `today`, `yesterday`,
 * month names (`dec`, `december`, `dec 2025`), `#tag`, `@account`.
 */
import { addDays, monthOf, todayIST, weekStart, daysInMonth, type ISODate } from '../dates';

export interface ParsedQuery {
  text: string[];
  minPaise?: number;
  maxPaise?: number;
  from?: ISODate;
  to?: ISODate;
  tags: string[];
  accounts: string[];
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function monthRange(ym: string): { from: ISODate; to: ISODate } {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  return { from: `${ym}-01`, to: `${ym}-${String(daysInMonth(y, m)).padStart(2, '0')}` };
}

function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number) as [number, number];
  const idx = y * 12 + (m - 1) + by;
  return `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, '0')}`;
}

function amount(s: string): number | undefined {
  const n = Number(s.replace(/[,₹]/g, '').replace(/k$/i, '000'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : undefined;
}

export function parseQuery(input: string, now: Date = new Date()): ParsedQuery {
  const today = todayIST(now);
  const q: ParsedQuery = { text: [], tags: [], accounts: [] };
  let rest = ` ${input.toLowerCase()} `;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    rest = rest.replace(re, (...args) => {
      fn(args as unknown as RegExpMatchArray);
      return ' ';
    });
  };
  const setRange = (r: { from: ISODate; to: ISODate }) => {
    q.from = r.from;
    q.to = r.to;
  };

  take(/\s>=?\s*₹?([\d,]+(?:\.\d+)?k?)(?=\s)/g, (m) => (q.minPaise = amount(m[1]!)));
  take(/\s<=?\s*₹?([\d,]+(?:\.\d+)?k?)(?=\s)/g, (m) => (q.maxPaise = amount(m[1]!)));
  take(/\s#([\p{L}\d_-]+)(?=\s)/gu, (m) => q.tags.push(m[1]!));
  take(/\s@([\p{L}\d_-]+)(?=\s)/gu, (m) => q.accounts.push(m[1]!));
  take(/\slast\s+month(?=\s)/g, () => setRange(monthRange(shiftMonth(monthOf(today), -1))));
  take(/\sthis\s+month(?=\s)/g, () => setRange(monthRange(monthOf(today))));
  take(/\sthis\s+week(?=\s)/g, () => setRange({ from: weekStart(today), to: addDays(weekStart(today), 6) }));
  take(/\slast\s+week(?=\s)/g, () =>
    setRange({ from: addDays(weekStart(today), -7), to: addDays(weekStart(today), -1) }),
  );
  take(/\stoday(?=\s)/g, () => setRange({ from: today, to: today }));
  take(/\syesterday(?=\s)/g, () => setRange({ from: addDays(today, -1), to: addDays(today, -1) }));
  take(/\s(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?(?=\s)/g, (m) => {
    const mi = MONTHS.indexOf(m[1]!) + 1;
    let year = m[2] ? Number(m[2]) : Number(today.slice(0, 4));
    // A month later than this one without a year means last year's.
    if (!m[2] && mi > Number(today.slice(5, 7))) year -= 1;
    setRange(monthRange(`${year}-${String(mi).padStart(2, '0')}`));
  });
  q.text = rest.split(/\s+/).filter(Boolean);
  return q;
}

export interface Searchable {
  date: ISODate;
  amount: number;
  tags: string[];
  haystack: string; // merchant, note, category name, account label, lowercased
  accountHaystack: string;
}

export function matchesQuery(item: Searchable, q: ParsedQuery): boolean {
  if (q.minPaise != null && item.amount <= q.minPaise) return false;
  if (q.maxPaise != null && item.amount >= q.maxPaise) return false;
  if (q.from && item.date < q.from) return false;
  if (q.to && item.date > q.to) return false;
  if (q.tags.some((t) => !item.tags.includes(t))) return false;
  if (q.accounts.some((a) => !item.accountHaystack.includes(a))) return false;
  return q.text.every((w) => item.haystack.includes(w));
}

export function isEmptyQuery(q: ParsedQuery): boolean {
  return (
    !q.text.length &&
    !q.tags.length &&
    !q.accounts.length &&
    q.minPaise == null &&
    q.maxPaise == null &&
    !q.from &&
    !q.to
  );
}

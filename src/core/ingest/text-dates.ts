/** Finds transaction dates and times inside bank message text (CLAUDE.md §8.5). */
import { diffDays, isValidISODate, type ISODate } from '../dates';

const MON: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

function year(y: string): number {
  const n = Number(y);
  return y.length <= 2 ? 2000 + n : n;
}

function iso(y: number, m: number, d: number): ISODate | null {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidISODate(s) ? s : null;
}

const PATTERNS: { re: RegExp; build: (m: RegExpExecArray) => ISODate | null }[] = [
  { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, build: (m) => iso(Number(m[1]), Number(m[2]), Number(m[3])) },
  { re: /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g, build: (m) => iso(year(m[3]!), Number(m[2]), Number(m[1])) },
  {
    re: /\b(\d{1,2})[-\s]?(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[-\s,]?\s?(\d{4}|\d{2})\b/gi,
    build: (m) => iso(year(m[3]!), MON[m[2]!.toLowerCase()]!, Number(m[1])),
  },
  {
    // "5th Dec 2026", "1st December, 26"
    re: /\b(\d{1,2})(?:st|nd|rd|th)\s*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[-\s,]*(\d{4}|\d{2})\b/gi,
    build: (m) => iso(year(m[3]!), MON[m[2]!.toLowerCase()]!, Number(m[1])),
  },
  {
    // "Dec 04, 2026", "December 4 2026"
    re: /\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi,
    build: (m) => iso(Number(m[3]), MON[m[1]!.toLowerCase()]!, Number(m[2])),
  },
];

/**
 * First date in the text that lies within ±60 days of the day the message arrived.
 * Anything else (a due date far away, a typo) is ignored and the caller uses the arrival date.
 */
export function findDate(text: string, receivedDate: ISODate): ISODate | null {
  const found: { at: number; date: ISODate }[] = [];
  for (const { re, build } of PATTERNS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const d = build(m);
      if (d && Math.abs(diffDays(d, receivedDate)) <= 60) found.push({ at: m.index, date: d });
    }
  }
  found.sort((a, b) => a.at - b.at);
  return found[0]?.date ?? null;
}

/** "10:21", "10:21:33", "3:05 PM", "15:18:02 IST" → "HH:mm" (24 h). */
export function findTime(text: string): string | null {
  // Not the tail of a date ("2026-12-05:15:30:00" is 15:30, not 05:15).
  const m = /(?<![\d\-/.])\b([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?\s*(am|pm)?\b/i.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const ap = m[3]?.toLowerCase();
  if (ap === 'pm' && h < 12) h += 12;
  if (ap === 'am' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

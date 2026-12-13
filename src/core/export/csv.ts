import { FOR_WHOM_LABELS, type ForWhom } from '../quicktag/for-whom';

/**
 * CSV export. Cells are quoted per RFC 4180, and any cell that a spreadsheet could read as a formula
 * (=, +, -, @, tab, CR) gets a leading apostrophe, so a merchant name can never run code in Excel.
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(
  header: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[],
): string {
  return [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export interface CsvTxn {
  date: string;
  time: string | null;
  direction: 'debit' | 'credit';
  amount: number;
  kind: string;
  payee: string | null;
  category: string | null;
  /** Who it was for (Quick tag); empty cell when not tagged. */
  forWhom?: ForWhom | null;
  account: string | null;
  method: string;
  note: string | null;
  tags: string[];
}

export function txnsToCsv(txns: readonly CsvTxn[]): string {
  return toCsv(
    [
      'Date',
      'Time',
      'Type',
      'Amount (INR)',
      'Kind',
      'Paid to / from',
      'Category',
      'For',
      'Account',
      'Method',
      'Note',
      'Tags',
    ],
    txns.map((t) => [
      t.date,
      t.time,
      t.direction === 'debit' ? 'Out' : 'In',
      (t.amount / 100).toFixed(2),
      t.kind,
      t.payee,
      t.category,
      t.forWhom ? FOR_WHOM_LABELS[t.forWhom] : null,
      t.account,
      t.method,
      t.note,
      t.tags.map((x) => `#${x}`).join(' '),
    ]),
  );
}

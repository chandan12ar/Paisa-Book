/** Small display helpers shared by screens (pure, testable). */
import { formatDate, todayIST, addDays, type ISODate } from './dates';

export function timeAgo(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return 'never';
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return 'unknown';
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function dayLabel(date: ISODate, now: Date = new Date()): string {
  const today = todayIST(now);
  if (date === today) return 'Today';
  if (date === addDays(today, -1)) return 'Yesterday';
  if (date === addDays(today, 1)) return 'Tomorrow';
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const dow = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return date.slice(0, 4) === today.slice(0, 4)
    ? `${dow}, ${formatDate(date).replace(/ \d{4}$/, '')}`
    : `${dow}, ${formatDate(date)}`;
}

export const KIND_LABELS: Record<string, string> = {
  expense: 'Spent',
  income: 'Income',
  transfer: 'Transfer',
  refund: 'Refund',
  emi: 'EMI',
  card_payment: 'Card bill',
  lend_out: 'Lent',
  lend_in: 'Borrowed',
  ignored: 'Ignored',
};

export const PAY_METHOD_LABELS: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  nach: 'AutoPay',
  netbanking: 'Bank transfer',
  cash: 'Cash',
  atm: 'ATM',
  other: 'Other',
};

export function greeting(now: Date = new Date()): string {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Kolkata' }).format(now),
  );
  if (h < 5) return 'Good night';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

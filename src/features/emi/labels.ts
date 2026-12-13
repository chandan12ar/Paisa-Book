import type { InstalmentStatus, Mandate, ObligationType } from '../../core/emi/types';

export const OBLIGATION_TYPES: { value: ObligationType; label: string; emoji: string }[] = [
  { value: 'emi', label: 'EMI / loan', emoji: '🧾' },
  { value: 'credit_card', label: 'Card bill', emoji: '💳' },
  { value: 'subscription', label: 'Subscription', emoji: '🔁' },
  { value: 'bill', label: 'Bill', emoji: '💡' },
  { value: 'rent', label: 'Rent', emoji: '🏠' },
  { value: 'sip', label: 'SIP', emoji: '📈' },
];

export const MANDATES: { value: Mandate; label: string }[] = [
  { value: 'nach', label: 'Bank AutoPay (NACH)' },
  { value: 'upi_autopay', label: 'UPI AutoPay' },
  { value: 'si_card', label: 'Card standing instruction' },
  { value: 'manual', label: 'I pay it myself' },
];

export const MANDATE_SHORT: Record<Mandate, string> = {
  nach: 'AutoPay',
  upi_autopay: 'UPI AutoPay',
  si_card: 'Card SI',
  manual: 'Manual',
};

export const STATUS: Record<InstalmentStatus, { label: string; tone: 'default' | 'success' | 'warning' | 'danger' }> = {
  upcoming: { label: 'Upcoming', tone: 'default' },
  due: { label: 'Due', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  missed: { label: 'Not seen', tone: 'danger' },
  double_debited: { label: 'Taken twice', tone: 'danger' },
  skipped: { label: 'Skipped', tone: 'default' },
};

export function typeEmoji(t: ObligationType): string {
  return OBLIGATION_TYPES.find((x) => x.value === t)?.emoji ?? '🧾';
}

export function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${n % 10 > 3 ? 'th' : s}`;
}

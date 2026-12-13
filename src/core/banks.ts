/** Display names for bank ids used by the parser and accounts. */
export const BANK_LABELS: Record<string, string> = {
  unionbank: 'Union Bank',
  icici: 'ICICI',
  hdfc: 'HDFC',
  sbi: 'SBI',
  axis: 'Axis',
  kotak: 'Kotak',
  phonepe: 'PhonePe',
  cash: 'Cash',
  other: 'Bank',
};

export const BANK_CHOICES = ['unionbank', 'icici', 'hdfc', 'sbi', 'axis', 'kotak', 'other'] as const;

export function bankLabel(bank: string | null | undefined): string {
  return (bank && BANK_LABELS[bank]) || 'Bank';
}

/** "Union Bank ••0042" */
export function accountLabel(
  bank: string | null | undefined,
  last4: string | null | undefined,
  name?: string | null,
): string {
  if (name) return last4 && !name.includes(last4) ? `${name} ••${last4}` : name;
  return last4 ? `${bankLabel(bank)} ••${last4}` : bankLabel(bank);
}

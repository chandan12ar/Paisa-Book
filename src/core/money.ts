/**
 * Money helpers. All stored amounts are integer paise.
 * Formatting follows the Indian numbering system (1,23,456.50).
 */
export type Paise = number;

const AMOUNT_RE = /^\s*(-)?\s*(?:₹|rs\.?|inr)?\s*(-)?\s*([\d,]*\d)(?:\.(\d{1,2}))?\s*$/i;

/** Parse a user or SMS amount string ("Rs. 1,499.5", "₹ 20", "1499") into paise. Returns null if not a valid amount. */
export function parseAmountToPaise(input: string): Paise | null {
  const m = AMOUNT_RE.exec(input);
  if (!m) return null;
  const negative = Boolean(m[1] || m[2]);
  const rupees = m[3]!.replace(/,/g, '');
  if (!/^\d+$/.test(rupees)) return null;
  const fraction = (m[4] ?? '').padEnd(2, '0');
  const paise = Number(rupees) * 100 + Number(fraction || '0');
  if (!Number.isSafeInteger(paise)) return null;
  return negative ? -paise : paise;
}

/** Convert a rupee float (legacy data) to paise, rounding half away from zero. */
export function rupeesToPaise(rupees: number): Paise {
  const sign = rupees < 0 ? -1 : 1;
  // toPrecision(12) removes binary noise (1.005 × 100 = 100.49999…) before rounding.
  return sign * Math.round(Number((Math.abs(rupees) * 100).toPrecision(12)));
}

/** Group digits Indian style: 1234567 → "12,34,567". */
export function groupIndian(intDigits: string): string {
  if (intDigits.length <= 3) return intDigits;
  const last3 = intDigits.slice(-3);
  const rest = intDigits.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

export interface FormatOptions {
  /** Show paise even when zero. Default: show only if non-zero. */
  alwaysPaise?: boolean;
  /** Include the ₹ symbol. Default true. */
  symbol?: boolean;
  /** Show a leading + for positive values. */
  signed?: boolean;
}

/** Format paise as ₹1,23,456.50. */
export function formatINR(paise: Paise, opts: FormatOptions = {}): string {
  const { alwaysPaise = false, symbol = true, signed = false } = opts;
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  let out = groupIndian(String(rupees));
  if (p !== 0 || alwaysPaise) out += '.' + String(p).padStart(2, '0');
  if (symbol) out = '₹' + out;
  if (neg) out = '−' + out;
  else if (signed && paise > 0) out = '+' + out;
  return out;
}

/** Compact Indian format: ₹950, ₹12.5K, ₹1.2L, ₹3.4Cr. */
export function formatINRCompact(paise: Paise): string {
  const neg = paise < 0;
  const rupees = Math.abs(paise) / 100;
  let out: string;
  const trim = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(/\.0$/, '');
  if (rupees >= 1_00_00_000) out = trim(rupees / 1_00_00_000) + 'Cr';
  else if (rupees >= 1_00_000) out = trim(rupees / 1_00_000) + 'L';
  else if (rupees >= 1_000) out = trim(rupees / 1_000) + 'K';
  else out = String(Math.round(rupees));
  return (neg ? '−₹' : '₹') + out;
}

/** Text for screen readers: "1,499 rupees 50 paise". */
export function spokenINR(paise: Paise): string {
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  let s = `${groupIndian(String(r))} rupees`;
  if (p) s += ` ${p} paise`;
  return neg ? `minus ${s}` : s;
}

export const MASKED_AMOUNT = '₹••••';

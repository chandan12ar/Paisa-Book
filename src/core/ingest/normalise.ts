/** Turns a parsed message into ledger-ready values (CLAUDE.md §8.6). Pure. */
import { istMidnight, type ISODate } from '../dates';
import type { Channel, ParsedMessage } from './types';

export type PayMethod = 'upi' | 'card' | 'nach' | 'netbanking' | 'cash' | 'atm' | 'other';

export function payMethodFor(channel: Channel | null, cardLast4: string | null): PayMethod {
  switch (channel) {
    case 'upi':
      return 'upi';
    case 'upi_autopay':
    case 'nach':
      return 'nach'; // mandate debits: what the EMI matcher looks for
    case 'imps':
    case 'neft':
    case 'rtgs':
    case 'netbanking':
      return 'netbanking';
    case 'atm':
      return 'atm';
    case 'pos':
    case 'card':
      return 'card';
    default:
      return cardLast4 ? 'card' : 'other';
  }
}

const LEADING_NOISE =
  /^(?:(?:nach|ach|ecs|upi|pos|imps|neft|rtgs|si|ach\s*d)[-\s/]+|refund\s+(?:from|for)\s+|trf\s+to\s+)+/i;

/** Stable key for "the same merchant": the VPA when there is one, else the cleaned lowercase name. */
export function merchantKey(merchantRaw: string | null, vpa: string | null): string | null {
  if (vpa) return vpa.toLowerCase();
  if (!merchantRaw) return null;
  const k = merchantRaw
    .toLowerCase()
    .replace(LEADING_NOISE, '')
    .replace(/\b(pvt|private|ltd|limited|llp|inc|india|financial|services)\b\.?/g, ' ')
    .replace(/[^a-z0-9@. ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return k.length >= 2 ? k : null;
}

function titleCase(s: string): string {
  return s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase());
}

/** What the user sees: "swiggy.stores@axl" → "Swiggy Stores", "BAJAJ FINANCE LTD" → "Bajaj Finance Ltd". */
export function merchantDisplay(merchantRaw: string | null, vpa: string | null): string | null {
  const source = merchantRaw && !merchantRaw.includes('@') ? merchantRaw : (vpa ?? merchantRaw);
  if (!source) return null;
  if (source.includes('@')) {
    const local = source
      .split('@')[0]!
      .replace(/\d+/g, ' ')
      .replace(/[._-]+/g, ' ')
      .trim();
    return local ? titleCase(local) : source;
  }
  const cleaned = source.replace(LEADING_NOISE, '').trim() || source;
  return cleaned === cleaned.toUpperCase() ? titleCase(cleaned) : cleaned;
}

const BUSINESS_WORDS =
  /\b(pvt|ltd|limited|llp|store|stores|shop|mart|traders|enterprises|services|solutions|foods|restaurant|hotel|cafe|bakery|pharmacy|medical|hospital|clinic|finance|bank|insurance|payments|technologies|tech|retail|fresh|super|market|digital|online|india|motors|fuel|petrol|travels|tours)\b/i;
const MERCHANT_MARKERS =
  /(paytmqr|bharatpe|\bq\d{6,}|\.rzp|razorpay|\bpos\b|@(?:ybl|axl|ibl)?.*\b(?:merchant|biz)\b|\bmerchant\b|instamart|swiggy|zomato|amazon|flipkart)/i;
const BIG_BRANDS =
  /\b(netflix|spotify|uber|ola|rapido|airtel|jio|dmart|blinkit|zepto|bigbasket|myntra|ajio|snapmint|bajaj|hdfc|icici|sbi|axis|kotak|google|apple|microsoft|openai)\b/i;

/**
 * Person or shop? Only a first guess: the user's answer is stored on the merchant for good.
 * Returns true (person), false (shop) or null (can't tell).
 */
export function guessIsPerson(merchantRaw: string | null, vpa: string | null): boolean | null {
  const text = `${merchantRaw ?? ''} ${vpa ?? ''}`;
  if (!text.trim()) return null;
  if (MERCHANT_MARKERS.test(text) || BUSINESS_WORDS.test(text) || BIG_BRANDS.test(text)) return false;
  if (vpa) {
    const local = vpa.split('@')[0]!;
    if (/^\d{10}$/.test(local) || /^\+?\d{10,12}$/.test(local)) return true;
    if (/^[a-z]+(?:[._][a-z]+)?\d{0,4}$/i.test(local) && !/(pay|store|shop|mart|biz|merchant)/i.test(local))
      return true;
  }
  if (
    merchantRaw &&
    /^[A-Za-z]+(?:\s+[A-Za-z]\.?|\s+[A-Za-z]+){0,2}$/.test(merchantRaw.trim()) &&
    !/@/.test(merchantRaw)
  ) {
    return merchantRaw.trim().split(/\s+/).length <= 3 ? true : null;
  }
  return null;
}

const CARD_PAYMENT_RE = /\b(credit\s*card|card\s*(?:bill|payment|dues?)|cc\s*payment|billdesk.*card|card.*billdesk)\b/i;
export function looksLikeCardPayment(text: string): boolean {
  return CARD_PAYMENT_RE.test(text);
}

const SALARY_RE = /\b(salary|sal\b|payroll|wages)\b/i;
/** Salary-like credit: ≥ ₹10,000 with salary words, or a NEFT/RTGS credit that large. */
export function looksLikeSalary(text: string, parsed: ParsedMessage): boolean {
  if (parsed.direction !== 'credit' || parsed.amountPaise < 1_000_000) return false;
  return SALARY_RE.test(text) || parsed.channel === 'neft' || parsed.channel === 'rtgs';
}

/** Epoch ms of a business date + optional "HH:mm" (IST). Missing time → midday, flagged by the caller. */
export function instantOf(date: ISODate, time: string | null): number {
  const base = istMidnight(date).getTime();
  if (!time) return base + 12 * 3_600_000;
  const [h, m] = time.split(':').map(Number);
  return base + (h! * 60 + m!) * 60_000;
}

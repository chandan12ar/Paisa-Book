/**
 * Message classification (CLAUDE.md §8.4). Order matters; first match wins.
 * OTP text is never returned or stored by anything downstream.
 */
import type { MessageClass } from './types';

export const OTP_RE =
  /\b(otp|one[\s-]?time\s*pass(?:word|code)|verification\s*code|security\s*code|do\s*not\s*share|cvv|pin)\b/i;
const OTP_STRONG_RE = /\b(otp|one[\s-]?time\s*pass(?:word|code)|verification\s*code|security\s*code)\b/i;
const PAST_TXN_RE = /\b(debited|credited|spent|sent|paid|received|withdrawn)\b/i;
const AMOUNTS_G = /(?:rs\.?|inr|₹)\s*:?\s*[\d,]+(?:\.\d{1,2})?/gi;
const ACCOUNTS_G = /(?:a\/?c|acct|account|card)(?:\s*no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*•]*\d{3,6}/gi;

/**
 * True for one-time-password messages. A real transaction alert that only carries a safety tail
 * ("never share your OTP/PIN") is not an OTP message; one that carries an actual code is.
 */
export function isOtpMessage(text: string): boolean {
  const t = text.replace(/\s+/g, ' ');
  if (!OTP_RE.test(t)) return false;
  const stripped = t.replace(AMOUNTS_G, ' ').replace(ACCOUNTS_G, ' ');
  // A 4–8 digit code sitting next to the OTP words ("OTP is 482913", "482913 is your OTP").
  const hasCode =
    /\b(otp|code|password|passcode)\b\D{0,20}(?<![x*•\d])\d{4,8}\b/i.test(stripped) ||
    /(?<![x*•\d\-/])\b\d{4,8}\b\D{0,25}\b(otp|one[\s-]?time|verification\s*code|security\s*code)\b/i.test(stripped);
  if (OTP_STRONG_RE.test(t) && hasCode) return true;
  return !PAST_TXN_RE.test(t);
}
const PROMO_RE =
  /\b(offer|cashback\s*(?:up\s*to|upto)|pre[\s-]?approved|apply\s*now|limited\s*period|\bwin\b|congratulations.*eligible|click\s*here\s*to\s*(?:apply|claim))/i;
const REMINDER_RE =
  /\b(is\s*due|due\s*on|due\s*date|will\s*be\s*debited|to\s*be\s*debited|payment\s*reminder|statement\s*(?:is\s*)?generated|minimum\s*amount\s*due|scheduled\s*for)\b/i;
const FAILED_RE =
  /\b(failed|declined|unsuccessful|reversed\s*due\s*to|could\s*not\s*be\s*processed|has\s*been\s*rejected)\b/i;
const REFUND_RE =
  /\b(refund(?:ed)?|reversal|reversed|cashback\s*(?:of\s*)?(?:rs\.?|inr|₹)?\s*[\d,.]*\s*(?:has\s*been\s*)?credited)\b/i;
// English plus common Hindi (Roman script) wording: "kat gaye" = deducted, "bheje" = sent, "jama hue" = deposited.
const DEBIT_RE =
  /\b(debited|debit\b|spent|sent|paid|withdrawn|withdrawal|purchase|dr\b|transferred\s*to|money\s*sent|kat(?:e|a|i)?\s*gay[ea]|kata\b|bhej[ae]|debit\s*hu[ae])/i;
const CREDIT_RE = /\b(credited|received|deposited|cr\b|added\s*to|jama\s*(?:hu[ae]|kiye|kiya)|prapt)/i;
const AMOUNT_RE = /(?:rs\.?|inr|₹)\s*:?\s*[\d,]+(?:\.\d{1,2})?|\b(?:debited|credited)\s*by\s*[\d,]+(?:\.\d{1,2})?/i;
const BALANCE_RE = /\b(?:avl|avail(?:able)?|aval|closing|clr)\.?\s*bal|\bbal(?:ance)?\b/i;

export function hasAmount(text: string): boolean {
  return AMOUNT_RE.test(text);
}

export function classify(text: string): MessageClass {
  const t = text.replace(/\s+/g, ' ');
  if (isOtpMessage(t)) return 'otp';
  const debitAt = t.search(DEBIT_RE);
  const creditAt = t.search(CREDIT_RE);
  // A promotional tail on a real transaction alert must not hide the transaction.
  if (PROMO_RE.test(t) && !(PAST_TXN_RE.test(t) && hasAmount(t))) return 'promo';
  if (REMINDER_RE.test(t)) return 'reminder';
  if (FAILED_RE.test(t)) return 'failed';
  if (REFUND_RE.test(t) && creditAt >= 0) return 'refund';
  if (!hasAmount(t)) return 'unrecognised';
  if (debitAt >= 0 && (creditAt < 0 || debitAt <= creditAt)) return 'debit';
  if (creditAt >= 0) return 'credit';
  if (BALANCE_RE.test(t)) return 'balance';
  return 'unrecognised';
}

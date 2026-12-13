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
  /\b(offer|cashback\s*(?:up\s*to|upto)|pre[\s-]?approved|apply\s*now|limited\s*period|\bwin\b|congratulations.*eligible|click\s*here\s*to\s*(?:apply|claim)|t\s*&\s*c(?:s)?\s*apply|use\s*(?:promo\s*)?code|hurry|instant\s*(?:personal\s*)?loan|click\s*(?:the\s*link|to\s*(?:know|avail|apply|claim))|to\s*avail|avail\s*now|get\s*(?:flat\s*)?(?:rs\.?|inr|₹)\s*[\d,]+\s*(?:cashback|off)\b|flat\s*(?:rs\.?|inr|₹)\s*[\d,]+\s*(?:cashback|off)\b)/i;
/** Signs that a message is about a real account event, so a promotional tail doesn't hide it. */
const TXN_EVIDENCE_RE =
  /(?:a\/?c|acct|account|card)(?:\s*no\.?)?\s*(?:ending\s*(?:with|in)?\s*)?[x*•]+\s?\d{3,6}|\b[\w.-]{2,}@[a-z]{2,}\b|\b(?:ref(?:erence)?|utr|rrn|upi)\s*(?:no\.?|id)?\s*[:.#-]?\s*[a-z]*\d{4,}/i;
const REMINDER_RE =
  /\b(is\s*due|due\s*on|due\s*date|(?:will|shall)\s*be\s*(?:auto[\s-]?)?(?:debited|deducted|charged|executed|processed|presented)|to\s*be\s*debited|payment\s*reminder|statement\s*(?:is\s*)?generated|minimum\s*amount\s*due|scheduled\s*for|mandate\s*[^.]{0,60}?(?:has\s*been\s*)?(?:successfully\s*)?(?:created|registered|set\s*up|activated)|next\s*debit\s*(?:on|date))\b/i;
/** A refund that is only promised ("will be credited in 5-7 days") is not money in yet. */
const PENDING_REFUND_RE =
  /\b(?:will\s*be\s*(?:credited|refunded|reversed|processed)|has\s*been\s*initiated|initiated|will\s*reflect)\b/i;
const FAILED_RE =
  /\b(failed|declined|unsuccessful|reversed\s*due\s*to|could\s*not\s*be\s*processed|has\s*been\s*rejected)\b/i;
const REFUND_RE =
  /\b(refund(?:ed)?|reversal|reversed|cashback\s*(?:of\s*)?(?:rs\.?|inr|₹)?\s*[\d,.]*\s*(?:has\s*been\s*)?credited)\b/i;
// English plus common Hindi, in Roman script ("kat gaye" = deducted, "bheje" = sent, "jama hue" = deposited)
// and in Devanagari ("डेबिट" = debit, "निकासी" = withdrawal, "जमा" = deposited, "क्रेडिट" = credit).
const DEBIT_RE =
  /\b(debited|debit\b(?!\s*card)|spent|sent|paid|withdrawn|withdrawal|purchase|dr\b|transferred\s*to|money\s*sent|kat(?:e|a|i)?\s*gay[ea]|kata\b|bhej[ae]|debit\s*hu[ae])|डेबिट|निकासी|निकाले|काटे\s*गए/i;
const CREDIT_RE =
  /\b(credited|received|deposited|cr\b|added\s*to|ha(?:s|ve)\s*a\s*credit\b|credit\s*by\b|jama\s*(?:hu[ae]|kiye|kiya)|prapt)|जमा|क्रेडिट\s*(?:किए|किया|हुए)|प्राप्त/i;
/** Spend wording that only counts when no credit word is present ("Txn Rs.1,299 On HDFC Bank Card"). */
const WEAK_DEBIT_RE =
  /\b(?:charged|txn\s*(?:of\s*)?(?:rs\.?|inr|₹)|transaction\s*of\s*(?:rs\.?|inr|₹)|(?:has\s*been|was|is)\s*used\s*(?:for|at)|payment\s*of\s*(?:rs\.?|inr|₹)\s*[\d,.]+[^.]*?\b(?:was\s*)?success(?:ful(?:ly)?)?)/i;
const AMOUNT_RE = /(?:rs\.?|inr|₹)\s*:?\s*[\d,]+(?:\.\d{1,2})?|\b(?:debited|credited)\s*by\s*[\d,]+(?:\.\d{1,2})?/i;
const BALANCE_RE =
  /\b(?:avl|avail(?:able)?|aval|closing|clr)\.?\s*(?:bal|(?:credit\s*)?(?:limit|lmt))|\bbal(?:ance)?\b/i;

export function hasAmount(text: string): boolean {
  return AMOUNT_RE.test(text);
}

export function classify(text: string): MessageClass {
  const t = text.replace(/\s+/g, ' ');
  if (isOtpMessage(t)) return 'otp';
  const debitAt = t.search(DEBIT_RE);
  const creditAt = t.search(CREDIT_RE);
  // A promotional tail on a real transaction alert must not hide the transaction.
  if (PROMO_RE.test(t) && !(PAST_TXN_RE.test(t) && hasAmount(t) && TXN_EVIDENCE_RE.test(t))) return 'promo';
  if (REMINDER_RE.test(t)) return 'reminder';
  const refundWord = REFUND_RE.test(t);
  // Money returned for a failed payment ("credited ... towards reversal of failed UPI txn") is a refund.
  const refundCredited = refundWord && (creditAt >= 0 || /\brefunded\b/i.test(t)) && !PENDING_REFUND_RE.test(t);
  if (FAILED_RE.test(t) && !(refundCredited && creditAt >= 0)) return 'failed';
  if (refundWord && PENDING_REFUND_RE.test(t)) return 'reminder';
  if (refundCredited) return 'refund';
  if (!hasAmount(t)) return 'unrecognised';
  if (debitAt >= 0 && (creditAt < 0 || debitAt <= creditAt)) return 'debit';
  if (creditAt >= 0) return 'credit';
  if (WEAK_DEBIT_RE.test(t)) return 'debit';
  if (BALANCE_RE.test(t)) return 'balance';
  return 'unrecognised';
}

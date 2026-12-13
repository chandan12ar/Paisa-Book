/**
 * Bank/UPI message parser (CLAUDE.md §8.5). Bank profiles run first and may supply any field;
 * the generic parser fills in the rest, so a profile that doesn't match simply falls through.
 */
import { toISODate, toTimeHHmm } from '../dates';
import { parseAmountToPaise } from '../money';
import { PROFILES, detectBank } from './banks';
import { ACCOUNT_RE, VPA_RE } from './patterns';
import { findDate, findTime } from './text-dates';
import type { BankId, Channel, ParsedMessage, ProfileFields } from './types';

const AMOUNT_G = /(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d{1,2})?)/gi;
const BALANCE_RE =
  /(?:avl|avail(?:able)?|aval|clr|closing)\.?\s*(?:bal(?:ance)?|(?:credit\s*)?(?:lmt|limit))[\s:.-]*(?:(?:is|of)\s*)?(?:rs\.?|inr|₹)?\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i;
const BALANCE_CONTEXT_RE = /(?:avl|avail(?:able)?|aval|clr|closing|bal(?:ance)?|limit|lmt)\.?[\s:.-]*(?:is\s*)?$/i;
// "Card XX0045", "Card ending 0045", "Card no. XX0045", "Card Account 4xxx xxxx xxxx 0045".
const CARD_RE = /card\s*(?:account\s*)?(?:ending\s*(?:with|in)?|no\.?)?\s*(?:\d?[x*•]+[\s-]?)*(\d{4})\b/i;
const REF_RE =
  /(?:\bupi\s*ref(?:\s*no)?|\b(?:upi|imps)[:\s]|\bref(?:erence)?\s*(?:no|id|num(?:ber)?)?|\butr(?:\s*no)?|\brrn|\btxn(?:\s*(?:id|no))?|\btransaction\s*(?:id|no|number))[\s:.#-]*(?=[a-z]*\d)([a-z0-9]{6,22})\b/i;

const DEBIT_MERCHANT_RE =
  /(?:\btrf\s+to\b|\btransfer(?:red)?\s+to\b|\bto\b|\btowards\b|\bat\b|\binfo[:\s]|\bfor\b)\s*(?:vpa\s*)?[:-]?\s*([^\n]+?)(?=\s+on\b|\s+via\b|\s+ref\b|\s+refno\b|\s+utr\b|\s+rrn\b|\s+upi\b|\s+avl\b|\s+avail|\s+using\b|\s+from\b|\s+dated\b|\s+(?:has|have|is|was)\s+been\b|\s*\(|\.\s|\.$|,|;|\n|$)/gi;
const CREDIT_MERCHANT_RE =
  /(?:\btransfer\s+from\b|\brefund\s+(?:for|from)\b|\bfrom\b|\bby\b)\s*(?:vpa\s*)?[:-]?\s*([^\n]+?)(?=\s+on\b|\s+via\b|\s+ref\b|\s+refno\b|\s+utr\b|\s+rrn\b|\s+upi\b|\s+avl\b|\s+avail|\s+to\b|\s+in\s+(?:your\b|[a-z]+\s+bank\b)|\s+credited\b|\s+using\b|\s+dated\b|\s+(?:has|have|is|was)\s+been\b|\s*\(|\.\s|\.$|,|;|\n|$)/gi;
const NOT_A_MERCHANT =
  /^(?:your\b|you\b|the\b|a\/?c\b|acct\b|account\b|ac\b|card\b|rs\b|rs\.|rs\d|inr\b|₹|\d|\(|mob\s*bk|mobile\s*banking|net\s*banking|upi\b|imps\b|neft\b|rtgs\b|pos\b|bank\b|dispute|any\b|more\s+details|details|query|help|block|not\s+you|date\b|txn\b|transaction\b|transfer\b|trf\b|deposit\b|amount\b|x+\d)/i;

export function detectChannel(text: string): Channel | null {
  const t = text.toLowerCase();
  if (/\b(auto\s?pay|upi\s*mandate|e-?mandate.*upi)\b/.test(t)) return 'upi_autopay';
  if (/\b(nach|ecs|ach\b|ach[-\s]?d|mandate|standing\s*instruction|\bsi\b)/.test(t)) return 'nach';
  if (/\batm\b|cash\s*withdrawal|withdrawn\s*at/.test(t)) return 'atm';
  if (/\bpos\b/.test(t)) return 'pos';
  if (/\bupi\b|\bvpa\b|@[a-z]{2,}/.test(t)) return 'upi';
  if (/\bimps\b/.test(t)) return 'imps';
  if (/\bneft\b/.test(t)) return 'neft';
  if (/\brtgs\b/.test(t)) return 'rtgs';
  if (/\bcard\b/.test(t)) return 'card';
  if (/net\s*banking|\bmob\s*bk\b|mobile\s*banking|internet\s*banking/.test(t)) return 'netbanking';
  return null;
}

function cleanMerchant(raw: string): string | null {
  let s = raw
    .replace(/^(?:vpa|m\/s|merchant)\s+/i, '')
    .replace(/\s+a\/?c\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .replace(/[\s.:;,*-]+$/, '')
    .replace(/^[\s.:;,*-]+/, '')
    .trim();
  if (s.length > 48) s = s.slice(0, 48).trim();
  if (s.length < 2 || NOT_A_MERCHANT.test(s)) return null;
  return s;
}

function firstMerchant(re: RegExp, text: string): string | null {
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const c = cleanMerchant(m[1] ?? '');
    if (c) return c;
    re.lastIndex = m.index + 1; // a rejected candidate may hide a later keyword inside it
  }
  return null;
}

function transactionAmount(text: string): number | null {
  AMOUNT_G.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = AMOUNT_G.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 24), m.index);
    if (BALANCE_CONTEXT_RE.test(before)) continue;
    const p = parseAmountToPaise(m[1]!);
    if (p != null && p > 0) return p;
  }
  return null;
}

function last4(digits: string | undefined | null): string | null {
  if (!digits) return null;
  return digits.length > 4 ? digits.slice(-4) : digits.padStart(4, '0');
}

/**
 * The customer's own account. When a message names two ("to ANIL A/c XX0099 from A/c XX0021"),
 * prefer the one next to "from"/"your" on a debit and "to"/"in"/"your" on a credit.
 */
function ownAccount(flat: string, direction?: 'debit' | 'credit'): string | null {
  const re = new RegExp(ACCOUNT_RE.source, 'gi');
  const all: { at: number; digits: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(flat))) all.push({ at: m.index, digits: m[1]! });
  if (all.length === 0) {
    // "from Union Bank of India XX0012", "in ICICI Bank XX0012" (UPI app notifications).
    const bankMasked = /\bbank\b(?:\s+of\s+[a-z]+)?\s+(?:savings\s+|current\s+)?[x*•]{2,}(\d{3,6})\b/i.exec(flat);
    return bankMasked ? last4(bankMasked[1]) : null;
  }
  if (all.length > 1 && direction) {
    const near = direction === 'debit' ? /\b(from|frm|your|debited)\s*$/i : /\b(to|in|into|your|credited)\s*$/i;
    const own = all.find((a) => near.test(flat.slice(Math.max(0, a.at - 16), a.at)));
    if (own) return last4(own.digits);
  }
  return last4(all[0]!.digits);
}

export function genericFields(text: string, direction?: 'debit' | 'credit'): ProfileFields {
  const flat = text.replace(/[ \t]+/g, ' ');
  const bal = BALANCE_RE.exec(flat);
  const vpa = VPA_RE.exec(flat)?.[0] ?? null;
  return {
    amountPaise: transactionAmount(flat) ?? undefined,
    accountLast4: ownAccount(flat, direction),
    cardLast4: CARD_RE.exec(flat)?.[1] ?? null,
    vpa: vpa ? vpa.toLowerCase() : null,
    reference: REF_RE.exec(flat)?.[1]?.toUpperCase() ?? null,
    availableBalancePaise: bal ? parseAmountToPaise(bal[1]!) : null,
    channel: detectChannel(flat),
  };
}

export interface ParseInput {
  text: string;
  direction: 'debit' | 'credit';
  receivedAt: string; // ISO timestamp
  sender?: string | null;
}

/** Parse a debit/credit/refund message. Returns null when no amount can be found. */
export function parseMessage(input: ParseInput): ParsedMessage | null {
  const text = input.text.trim();
  const received = new Date(input.receivedAt);
  const receivedDate = toISODate(received);
  const bank: BankId | null = detectBank(text, input.sender ?? null);

  let fromProfile: ProfileFields = {};
  const profile = PROFILES.find((p) => p.id === bank);
  if (profile) {
    for (const pat of profile.patterns) {
      const r = pat(text);
      if (r) {
        fromProfile = r;
        break;
      }
    }
  }
  const generic = genericFields(text, input.direction);
  const pick = <K extends keyof ProfileFields>(k: K): ProfileFields[K] =>
    fromProfile[k] !== undefined ? fromProfile[k] : generic[k];

  const amountPaise = pick('amountPaise');
  if (amountPaise == null || amountPaise <= 0) return null;

  const dateISO = fromProfile.dateISO ?? findDate(text, receivedDate) ?? receivedDate;
  const time = fromProfile.time ?? findTime(text) ?? (dateISO === receivedDate ? toTimeHHmm(received) : null);
  const vpa = pick('vpa') ?? null;

  let merchantRaw = fromProfile.merchantRaw ?? null;
  if (!merchantRaw) {
    merchantRaw = firstMerchant(input.direction === 'debit' ? DEBIT_MERCHANT_RE : CREDIT_MERCHANT_RE, text);
  }
  if (vpa && (!merchantRaw || merchantRaw.includes('@'))) merchantRaw = vpa;
  if (merchantRaw && vpa && merchantRaw.toLowerCase().replace(/^vpa\s*/, '') === vpa) merchantRaw = vpa;

  return {
    direction: input.direction,
    amountPaise,
    dateISO,
    time,
    accountLast4: pick('accountLast4') ?? null,
    cardLast4: pick('cardLast4') ?? null,
    bankHint: bank,
    merchantRaw,
    vpa,
    reference: pick('reference') ?? null,
    channel: pick('channel') ?? null,
    availableBalancePaise: pick('availableBalancePaise') ?? null,
  };
}

/** Balance-only alerts ("Avl bal in A/c XX12 is Rs 5,000"). */
export function parseBalance(text: string): { accountLast4: string | null; balancePaise: number } | null {
  const flat = text.replace(/\s+/g, ' ');
  const bal =
    BALANCE_RE.exec(flat) ?? /\bbal(?:ance)?\b[^₹]{0,60}?(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(flat);
  if (!bal) return null;
  const p = parseAmountToPaise(bal[1]!);
  if (p == null) return null;
  return { accountLast4: last4(ACCOUNT_RE.exec(flat)?.[1]), balancePaise: p };
}

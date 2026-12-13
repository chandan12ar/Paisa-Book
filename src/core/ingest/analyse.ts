/** classify + parse in one call: what one bank message says, before any database lookups. */
import { classify } from './classify';
import { parseBalance, parseMessage } from './parse';
import type { MessageClass, ParsedMessage } from './types';

export interface Analysis {
  cls: MessageClass;
  parsed: ParsedMessage | null;
  balance: { accountLast4: string | null; balancePaise: number } | null;
}

export function analyse(text: string, receivedAt: string, sender?: string | null): Analysis {
  let cls = classify(text);
  if (cls === 'otp') return { cls, parsed: null, balance: null }; // never parse or keep OTP text
  if (cls === 'debit' || cls === 'credit' || cls === 'refund') {
    const parsed = parseMessage({ text, direction: cls === 'debit' ? 'debit' : 'credit', receivedAt, sender });
    if (!parsed) cls = 'unrecognised';
    return { cls, parsed, balance: null };
  }
  if (cls === 'balance') {
    const balance = parseBalance(text);
    return balance ? { cls, parsed: null, balance } : { cls: 'unrecognised', parsed: null, balance: null };
  }
  return { cls, parsed: null, balance: null };
}

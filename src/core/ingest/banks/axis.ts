import type { BankProfile, Channel, ProfileFields } from '../types';
import { amt, clean, compact, l4, upiNarration } from './util';

/**
 * Axis Bank, multi-line alerts:
 * "INR 250.00 debited\nA/c no. XX0012\n05-12-26, 10:21:33\nUPI/P2M/TEST1234/SWIGGY\nNot you? ... - Axis Bank"
 * "Spent\nCard no. XX0045\nINR 899.00\n05-12-26 20:15:44\nSWIGGY INSTAMART\nAvl Lmt INR 40,101.00"
 */
function narration(t: string): ProfileFields | null {
  const upi = upiNarration(t);
  if (upi) return upi;
  const nach = /\b(?:NACH|ACH|ECS)[-\s]*(?:DR|D)?[-\s]*([A-Za-z][A-Za-z .&]+?)-([A-Z0-9]{6,22})\b/i.exec(t);
  if (nach) return { merchantRaw: clean(nach[1]), reference: nach[2]!.toUpperCase(), channel: 'nach' };
  const xfer = /\b(NEFT|IMPS|RTGS)\/([^/\n]+)\/([A-Z0-9]{6,22})\b/i.exec(t);
  if (xfer)
    return {
      merchantRaw: clean(xfer[2]),
      reference: xfer[3]!.toUpperCase(),
      channel: xfer[1]!.toLowerCase() as Channel,
    };
  const refund = /\bREFUND\/([^/\n]+)\/([A-Z0-9]{6,22})\b/i.exec(t);
  if (refund) return { merchantRaw: clean(refund[1]), reference: refund[2]!.toUpperCase() };
  return null;
}

export const axis: BankProfile = {
  id: 'axis',
  senderHints: ['AXISBK', 'AXISBN'],
  nameHints: /axis\s*bank/i,
  patterns: [
    (t) => {
      const m =
        /spent\s*\n\s*card\s*no\.?\s*[x*]*(\d{4})\s*\n\s*(?:inr|rs\.?)\s*([\d,]+(?:\.\d{1,2})?)\s*\n[^\n]*\n\s*([^\n]+)/i.exec(
          t,
        );
      if (!m) return null;
      return compact({ cardLast4: m[1], amountPaise: amt(m[2]), merchantRaw: clean(m[3]), channel: 'card' as const });
    },
    (t) => {
      const m =
        /(?:inr|rs\.?)\s*([\d,]+(?:\.\d{1,2})?)\s*(?:debited|credited)\s*\n?\s*a\/c\s*no\.?\s*[x*]*(\d{3,6})/i.exec(t);
      if (!m) return null;
      return compact({ amountPaise: amt(m[1]), accountLast4: l4(m[2]), ...(narration(t) ?? {}) });
    },
  ],
};

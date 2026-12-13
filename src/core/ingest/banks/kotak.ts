import type { BankProfile } from '../types';
import { amt, clean, compact, l4 } from './util';

/**
 * Kotak Mahindra Bank:
 * "Sent Rs.250.00 from Kotak Bank AC X0012 to swiggy@icici on 05-12-26.UPI Ref TEST1234. Not you, ..."
 * "Received Rs.500.00 in your Kotak Bank AC X0012 from ravi@okaxis on 05-12-26.UPI Ref:TEST1234."
 */
export const kotak: BankProfile = {
  id: 'kotak',
  senderHints: ['KOTAKB', 'KMBANK'],
  nameHints: /kotak/i,
  patterns: [
    (t) => {
      const m =
        /(sent|received)\s*rs\.?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:from|in)\s*(?:your\s*)?kotak\s*bank\s*a\/?c\s*[x*]*(\d{3,6})\s*(?:to|from)\s+(\S+?)\s+on\s/i.exec(
          t,
        );
      if (!m) return null;
      return compact({ amountPaise: amt(m[2]), accountLast4: l4(m[3]), merchantRaw: clean(m[4]) });
    },
  ],
};

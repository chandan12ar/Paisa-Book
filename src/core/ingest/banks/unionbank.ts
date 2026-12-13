import type { BankProfile } from '../types';
import { amt, clean, compact, l4 } from './util';

/**
 * Union Bank of India. Typical wording:
 * "A/c *0012 Debited for Rs:250.00 on 05-12-2026 10:21:33 by Mob Bk ref no TEST123456 Avl Bal Rs:12,345.67.If not you, Call ... -Union Bank of India"
 * "Your a/c XXXXX0012 is debited for Rs.499.00 on 05-12-26 and credited to a/c XXXXX0045 (UPI Ref no TEST1234567)"
 */
export const unionbank: BankProfile = {
  id: 'unionbank',
  senderHints: ['UNIONB', 'UBOI', 'UBINSB'],
  nameHints: /union\s*bank/i,
  patterns: [
    (t) => {
      const m =
        /a\/c\s*[*x]*(\d{3,6})\s*(?:is\s*)?(debited|credited)\s*(?:for|with|by)\s*rs\.?\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(
          t,
        );
      if (!m) return null;
      const by = /\bby\s+(?!rs\b)(?!mob\s*bk)([A-Za-z][\w .&'-]{1,40}?)(?=\s+ref\b|\s+avl|\.|,|$)/i.exec(
        t.slice(m.index + m[0].length),
      );
      const toAc = /credited\s+to\s+a\/c\s*[*x]*(\d{3,6})/i.exec(t);
      return compact({
        amountPaise: amt(m[3]),
        accountLast4: l4(m[1]),
        merchantRaw: toAc ? `A/c ••${l4(toAc[1])}` : clean(by?.[1]),
      });
    },
  ],
};

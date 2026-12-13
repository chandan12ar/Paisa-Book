import type { BankProfile } from '../types';
import { amt, clean, compact, l4 } from './util';

/**
 * State Bank of India. Typical wording (note: amount without "Rs"):
 * "Dear UPI user A/C X0012 debited by 250.0 on date 05Dec26 trf to SWIGGY Refno TEST12345. If not u? call ... -SBI"
 * "Dear SBI User, your A/c X0012-credited by Rs.5000 on 05Dec26 transfer from RAVI KUMAR Ref No TEST1234 -SBI"
 */
export const sbi: BankProfile = {
  id: 'sbi',
  senderHints: ['SBIINB', 'SBIUPI', 'SBMSMS', 'CBSSBI', 'ATMSBI', 'SBIPSG'],
  nameHints: /\bsbi\b|state\s*bank/i,
  patterns: [
    (t) => {
      const m =
        /a\/c(?:\s*no\.?)?\s*[x*]*(\d{3,6})[\s-]*(?:is\s*)?(debited|credited)\s*(?:by|for|with)\s*(?:rs\.?|inr)?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(
          t,
        );
      if (!m) return null;
      const party =
        /(?:trf\s+to|transfer\s+from|transfer\s+to|from)\s+([A-Za-z][\w .&'@-]*?)(?=\s+ref\b|\s+refno\b|\.|$)/i.exec(t);
      const ref = /ref\s*no\.?\s*:?\s*([A-Z0-9]{6,22})/i.exec(t);
      return compact({
        amountPaise: amt(m[3]),
        accountLast4: l4(m[1]),
        merchantRaw: clean(party?.[1]),
        reference: ref?.[1]?.toUpperCase(),
      });
    },
  ],
};

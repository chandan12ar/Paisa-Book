import type { BankProfile } from '../types';
import { amt, clean, compact, l4, upiNarration } from './util';

/**
 * ICICI Bank. Typical wording:
 * "ICICI Bank Acct XX012 debited for Rs 250.00 on 05-Dec-26; SWIGGY credited. UPI:TEST98765. Call ... for dispute."
 * "Dear Customer, Acct XX012 is credited with Rs 5,000.00 on 05-Dec-26 from RAVI KUMAR. UPI:TEST1234-ICICI Bank."
 * "INR 1,299.00 spent using ICICI Bank Card XX0045 on 05-Dec-26 on AMAZON. Avl Limit: INR 45,000.00."
 * "... has been credited with INR 25,000.00 on 05-Dec-26. Info:NEFT-TEST123-ACME TECH PVT LTD. The Available Balance is ..."
 * "ICICI Bank Acct XX012 is debited with INR 2,340.00 on 05-Dec-26. Info: ACH*BAJAJ FINANCE LTD*TEST123."
 */
export const icici: BankProfile = {
  id: 'icici',
  senderHints: ['ICICIB', 'ICICIT'],
  nameHints: /icici/i,
  patterns: [
    (t) => {
      const m = /acct\s*[x*]*(\d{3,6})\b[^;]*?\bdebit[^;]*;\s*([^.;]+?)\s+credited/i.exec(t);
      if (!m) return null;
      return compact({ accountLast4: l4(m[1]), merchantRaw: clean(m[2]) });
    },
    (t) => {
      const m =
        /(?:inr|rs\.?)\s*([\d,]+(?:\.\d{1,2})?)\s*spent\s*(?:using|on)\s*icici\s*bank\s*card\s*[x*]*(\d{4})[^.]*?\bon\s+(?:\d{1,2}-[a-z]{3}-\d{2,4}\s+(?:on|at)\s+)?([A-Za-z0-9][^.]*?)\.(?:\s|$)/i.exec(
          t,
        );
      if (!m) return null;
      return compact({ amountPaise: amt(m[1]), cardLast4: m[2], merchantRaw: clean(m[3]), channel: 'card' as const });
    },
    (t) => (/\binfo\s*:/i.test(t) ? upiNarration(t) : null),
  ],
};

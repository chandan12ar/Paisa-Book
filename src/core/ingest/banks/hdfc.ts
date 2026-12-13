import type { BankProfile, ProfileFields } from '../types';
import { amt, clean, compact, l4, upiNarration } from './util';

/**
 * HDFC Bank. Typical wording:
 * "Sent Rs.120.00 From HDFC Bank A/C *0012 To SWIGGY On 05/12/26 Ref TEST5678 Not You? Call ..."
 * "Money Received - INR 500.00 in HDFC Bank A/c xx0012 on 05-12-26 from VPA ravi@okaxis (UPI TEST1234)"
 * "Spent Rs.1299 On HDFC Bank Card 0045 At AMAZON On 2026-12-05:10:21:33"
 * "Update! INR 2,340.00 debited from HDFC Bank XX0012 on 05-DEC-26. Info: ACH D- BAJAJ FINANCE LTD-TEST998877. Avl bal:INR 10,000.00"
 * "Update! INR 65,000.00 deposited in HDFC Bank A/c XX0012 on 01-DEC-26 for NEFT Cr-ACME TECH PVT LTD-SALARY DEC."
 */
function parseHdfc(t: string): ProfileFields | null {
  const card =
    /spent\s*(?:rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)\s*on\s*hdfc\s*bank\s*card\s*[x*]*(\d{4})\s*at\s*(.+?)\s+on\s+(\d{4}-\d{2}-\d{2})(?::(\d{2}):(\d{2}))?/i.exec(
      t,
    );
  if (card) {
    return compact({
      amountPaise: amt(card[1]),
      cardLast4: card[2],
      merchantRaw: clean(card[3]),
      dateISO: card[4],
      time: card[5] ? `${card[5]}:${card[6]}` : undefined,
      channel: 'card' as const,
    });
  }
  const out: ProfileFields = {};
  const acct = /hdfc\s*bank\s*(?:a\/c\s*)?[x*]+(\d{3,6})/i.exec(t);
  if (acct) out.accountLast4 = l4(acct[1]);
  const nach = /info:?\s*(?:ach\s*d-?|nach-?|ecs-?)\s*([A-Za-z][A-Za-z .&]+?)\s*-\s*([A-Z0-9]{6,22})/i.exec(t);
  const neft = /\b(neft|imps|rtgs)\s*cr-\s*([A-Za-z][\w .&]+?)\s*-/i.exec(t);
  const sent = /from\s+hdfc\s+bank\s+a\/c\s*[x*]*(\d{3,6})\s+to\s+(.+?)\s+on\s/i.exec(t);
  const upi = upiNarration(t);
  if (nach) Object.assign(out, { merchantRaw: clean(nach[1]), reference: nach[2]!.toUpperCase(), channel: 'nach' });
  else if (neft) Object.assign(out, { merchantRaw: clean(neft[2]), channel: neft[1]!.toLowerCase() });
  else if (upi) Object.assign(out, upi);
  else if (sent) Object.assign(out, { accountLast4: l4(sent[1]), merchantRaw: clean(sent[2]), channel: 'upi' });
  return Object.keys(out).length ? compact(out) : null;
}

export const hdfc: BankProfile = {
  id: 'hdfc',
  senderHints: ['HDFCBK', 'HDFCBN'],
  nameHints: /hdfc\s*bank/i,
  patterns: [parseHdfc],
};

import type { BankProfile, ProfileFields } from '../types';
import { amt, clean, compact, l4, upiNarration } from './util';

/**
 * Union Bank of India. Typical wording:
 * "A/c *0012 Debited for Rs:250.00 on 05-12-2026 10:21:33 by Mob Bk ref no TEST123456 Avl Bal Rs:12,345.67.If not you, Call ... -Union Bank of India"
 * "A/c *0012 Debited for Rs:20.00 on 05-12-2026 10:21:33 by UPI ref no TEST512345678 Avl Bal Rs:1,234.56 -Union Bank of India"
 * "A/C X0012 DEBITED FOR RS:350 ON 05-DEC-26 BY UPI/DR/TEST600001/SWIGGY LIMITED AVL BAL RS:1,884.56"
 * "Your a/c XXXXX0012 is debited for Rs.499.00 on 05-12-26 and credited to a/c XXXXX0045 (UPI Ref no TEST1234567)"
 */
function parseUnion(t: string): ProfileFields | null {
  const m =
    /a\/c\s*[*x]*(\d{3,6})\s*(?:is\s*|has\s*been\s*)?(debited|credited)\s*(?:for|with|by)\s*(?:rs\.?|inr|₹)\s*:?\s*([\d,]+(?:\.\d{1,2})?)/i.exec(
      t,
    );
  if (!m) return null;
  const rest = t.slice(m.index + m[0].length);
  const narration = upiNarration(rest);
  // "by Mob Bk", "by UPI ref no …" and "by UPI from x@y" name a channel, not the other party.
  const by =
    /\bby\s+(?!rs\b)(?!mob\s*bk)(?!(?:upi|imps|neft|rtgs)\b(?:\s+ref\b|\s+from\b|\s*\/|\s*$))([A-Za-z][\w .&'-]{1,40}?)(?=\s+ref\b|\s+avl|\.|,|$)/i.exec(
      rest,
    );
  const toAc = /credited\s+to\s+a\/c\s*[*x]*(\d{3,6})/i.exec(t);
  return compact({
    amountPaise: amt(m[3]),
    accountLast4: l4(m[1]),
    ...(narration ?? {}),
    merchantRaw: toAc ? `A/c ••${l4(toAc[1])}` : (narration?.merchantRaw ?? clean(by?.[1])),
  });
}

export const unionbank: BankProfile = {
  id: 'unionbank',
  senderHints: ['UNIONB', 'UBOI', 'UBINSB'],
  nameHints: /union\s*bank|यूनियन\s*बैंक/i,
  patterns: [parseUnion],
};

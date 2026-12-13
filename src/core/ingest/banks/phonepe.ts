import type { BankProfile } from '../types';
import { amt, clean, compact } from './util';

/**
 * PhonePe app notifications (pasted, or captured by a notification automation):
 * "Paid ₹250 to Swiggy" · "Received ₹500 from Ravi Kumar" · "₹1,499 paid to Snapmint via AutoPay" · "Money sent ₹100 to Amma"
 */
export const phonepe: BankProfile = {
  id: 'phonepe',
  senderHints: ['PHONEPE', 'PHNPE'],
  nameHints: /phonepe/i,
  patterns: [
    (t) => {
      const m =
        /(?:paid|money\s*sent|sent)\s*₹\s*([\d,]+(?:\.\d{1,2})?)\s*to\s+(.+?)(?=\s+via\b|\s+using\b|\s+on\b|\s+from\b|[.\n]|$)/i.exec(
          t,
        ) ??
        /₹\s*([\d,]+(?:\.\d{1,2})?)\s*(?:paid|sent)\s*to\s+(.+?)(?=\s+via\b|\s+using\b|\s+on\b|[.\n]|$)/i.exec(t) ??
        /received\s*₹\s*([\d,]+(?:\.\d{1,2})?)\s*from\s+(.+?)(?=\s+via\b|\s+on\b|\s+in\b|[.\n]|$)/i.exec(t);
      if (!m) return null;
      const autopay = /auto\s?pay/i.test(t);
      return compact({
        amountPaise: amt(m[1]),
        merchantRaw: clean(m[2]),
        channel: autopay ? ('upi_autopay' as const) : ('upi' as const),
      });
    },
  ],
};

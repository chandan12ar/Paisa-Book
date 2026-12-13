/**
 * Monthly repayment planner for money you borrowed from people.
 * Pure and deterministic: given what you owe and what this month can spare, it says how much to pay
 * each person, and how long clearing everything takes at that pace.
 *
 * Rules, in order:
 * 1. Amounts are whole rupees rounded down to ₹100, so a plan is easy to pay by UPI.
 * 2. Anyone already overdue, then anyone due this month, is paid first (earliest date first), up to
 *    what they are owed.
 * 3. What is left is split by the chosen strategy:
 *    - 'share': in proportion to what each person is still owed, so everyone gets something each month;
 *    - 'smallest': smallest balance first, so people are cleared one by one.
 */
import type { ISODate } from '../dates';

export type RepayStrategy = 'share' | 'smallest';

export interface Debt {
  id: string;
  person: string;
  remaining: number; // paise, > 0
  dueDate: ISODate | null;
  date: ISODate;
}

export interface RepayLine {
  id: string;
  person: string;
  remaining: number;
  pay: number;
  dueDate: ISODate | null;
  overdue: boolean;
  dueThisMonth: boolean;
  clears: boolean;
}

export interface RepayScenario {
  months: number;
  monthly: number;
  fits: boolean;
}

export interface RepayPlan {
  strategy: RepayStrategy;
  owedTotal: number;
  /** What this month can spare for people, before rounding and capping. */
  available: number;
  thisMonth: number;
  lines: RepayLine[];
  /** Months to clear everything if you keep paying `thisMonth`; null when nothing can be paid. */
  monthsToClear: number | null;
  scenarios: RepayScenario[];
  /** Overdue and due-this-month amounts this month can't cover. */
  urgentShort: number;
}

export const STEP = 10_000; // ₹100 in paise

export const floorStep = (p: number): number => Math.max(0, Math.floor(p / STEP) * STEP);
const ceilStep = (p: number): number => Math.max(0, Math.ceil(p / STEP) * STEP);

function urgency(d: Debt, today: ISODate): number {
  if (d.dueDate && d.dueDate < today) return 0;
  if (d.dueDate && d.dueDate.slice(0, 7) === today.slice(0, 7)) return 1;
  return 2;
}

export function planRepayment(
  debts: readonly Debt[],
  available: number,
  today: ISODate,
  strategy: RepayStrategy = 'share',
): RepayPlan {
  const open = debts.filter((d) => d.remaining > 0);
  const owedTotal = open.reduce((s, d) => s + d.remaining, 0);
  const budget = Math.min(floorStep(available), ceilStep(owedTotal));
  const pay = new Map<string, number>(open.map((d) => [d.id, 0]));
  const room = (d: Debt) => d.remaining - pay.get(d.id)!;
  let left = budget;

  // 1. Overdue, then due this month: earliest date first.
  const urgent = open
    .filter((d) => urgency(d, today) < 2)
    .sort((a, b) => urgency(a, today) - urgency(b, today) || a.dueDate!.localeCompare(b.dueDate!));
  for (const d of urgent) {
    const give = Math.min(left, ceilStep(room(d)));
    pay.set(d.id, pay.get(d.id)! + give);
    left -= give;
  }
  const urgentNeed = urgent.reduce((s, d) => s + d.remaining, 0);
  const urgentPaid = urgent.reduce((s, d) => s + Math.min(d.remaining, pay.get(d.id)!), 0);

  // 2. The rest, by strategy.
  const rest = open.filter((d) => room(d) > 0);
  if (left > 0 && rest.length) {
    if (strategy === 'smallest') {
      const order = [...rest].sort((a, b) => room(a) - room(b) || a.date.localeCompare(b.date));
      for (const d of order) {
        if (left <= 0) break;
        const give = Math.min(left, ceilStep(room(d)));
        pay.set(d.id, pay.get(d.id)! + give);
        left -= give;
      }
    } else {
      const restTotal = rest.reduce((s, d) => s + room(d), 0);
      const pool = left;
      for (const d of rest) {
        const give = Math.min(floorStep((pool * room(d)) / restTotal), ceilStep(room(d)));
        pay.set(d.id, pay.get(d.id)! + give);
        left -= give;
      }
      // Rounding leftovers go to whoever still has the most to pay, ₹100 at a time.
      while (left >= STEP) {
        const d = [...rest].filter((x) => room(x) > 0).sort((a, b) => room(b) - room(a))[0];
        if (!d) break;
        const give = Math.min(left, ceilStep(room(d)), STEP);
        pay.set(d.id, pay.get(d.id)! + give);
        left -= give;
      }
    }
  }

  // Never ask for more than someone is owed (rounding up to ₹100 can overshoot by a few rupees).
  const lines: RepayLine[] = open
    .map((d) => {
      const p = Math.min(pay.get(d.id)!, d.remaining);
      return {
        id: d.id,
        person: d.person,
        remaining: d.remaining,
        pay: p,
        dueDate: d.dueDate,
        overdue: urgency(d, today) === 0,
        dueThisMonth: urgency(d, today) === 1,
        clears: p >= d.remaining,
      };
    })
    .sort((a, b) => b.pay - a.pay || a.remaining - b.remaining);
  const thisMonth = lines.reduce((s, l) => s + l.pay, 0);

  return {
    strategy,
    owedTotal,
    available: Math.max(0, available),
    thisMonth,
    lines,
    monthsToClear: owedTotal === 0 ? 0 : thisMonth > 0 ? Math.ceil(owedTotal / thisMonth) : null,
    scenarios:
      owedTotal === 0
        ? []
        : [3, 6, 12].map((months) => {
            const monthly = ceilStep(Math.ceil(owedTotal / months));
            return { months, monthly, fits: monthly <= floorStep(available) };
          }),
    urgentShort: Math.max(0, urgentNeed - urgentPaid),
  };
}

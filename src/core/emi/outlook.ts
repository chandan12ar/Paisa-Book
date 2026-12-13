/**
 * What the EMIs tab shows about the months ahead: loan progress, the outflow for the next 12 months
 * (so you can see when loans finish), and the yearly cost of bills and subscriptions. Pure.
 */
import { payoffSummary } from './payoff';
import { addMonths, dueDateFor, monthDiff } from './schedule';
import type { ObligationCore, ObligationType } from './types';

type Terms = Pick<
  ObligationCore,
  'type' | 'amount' | 'dueDay' | 'startDate' | 'endDate' | 'totalInstalments' | 'principal' | 'ratePct' | 'active'
>;

/** Types that are loans you pay down (have an end), as opposed to running bills and subscriptions. */
export const LOAN_TYPES: readonly ObligationType[] = ['emi'];

export function isLoan(o: Pick<ObligationCore, 'type'>): boolean {
  return LOAN_TYPES.includes(o.type);
}

/** Month (YYYY-MM) of the last instalment, or null when it runs with no end. */
export function lastMonth(o: Pick<Terms, 'startDate' | 'endDate' | 'totalInstalments' | 'dueDay'>): string | null {
  const start = o.startDate.slice(0, 7);
  const candidates: string[] = [];
  if (o.totalInstalments != null && o.totalInstalments > 0) candidates.push(addMonths(start, o.totalInstalments - 1));
  if (o.endDate) {
    // The end month counts only if its due date falls on or before the end date.
    const endMonth = o.endDate.slice(0, 7);
    candidates.push(dueDateFor(o.dueDay, endMonth) <= o.endDate ? endMonth : addMonths(endMonth, -1));
  }
  if (!candidates.length) return null;
  return candidates.sort()[0]!;
}

/** True when the obligation has an instalment due in `month`. */
export function dueInMonth(o: Pick<Terms, 'startDate' | 'endDate' | 'totalInstalments' | 'dueDay'>, month: string) {
  if (month < o.startDate.slice(0, 7)) return false;
  const last = lastMonth(o);
  return last == null || month <= last;
}

export interface LoanProgress {
  paid: number;
  /** Total instalments, when known. */
  total: number | null;
  /** 0..1, or null when the length is unknown. */
  fraction: number | null;
  /** What is still to pay in paise: outstanding principal when the loan terms are known, else EMIs left × amount. */
  amountLeft: number | null;
  monthsLeft: number | null;
  /** Month of the last EMI (YYYY-MM), or null for no end. */
  endMonth: string | null;
}

export function loanProgress(o: Terms, paidCount: number): LoanProgress {
  const endMonth = lastMonth(o);
  const total = o.totalInstalments ?? (endMonth ? monthDiff(o.startDate.slice(0, 7), endMonth) + 1 : null);
  const paid = Math.max(0, paidCount);
  const payoff = payoffSummary({ ...o, totalInstalments: total }, paid);
  const fraction = total ? Math.min(1, paid / total) : null;
  return {
    paid,
    total,
    fraction,
    amountLeft: payoff?.outstanding ?? null,
    monthsLeft: payoff?.monthsLeft ?? (total != null ? Math.max(0, total - paid) : null),
    endMonth,
  };
}

export interface OutflowMonth {
  month: string;
  /** Paise due that month across the obligations given. */
  total: number;
  /** Ids of obligations with their last instalment in this month. */
  finishing: string[];
}

/**
 * Monthly outflow from `fromMonth` for `months` months. Obligations with no fixed amount (a card bill
 * that varies) add nothing; paused ones are left out.
 */
export function monthlyOutflow(
  obligations: (Terms & { id: string })[],
  fromMonth: string,
  months = 12,
): OutflowMonth[] {
  const out: OutflowMonth[] = [];
  for (let i = 0; i < months; i++) {
    const month = addMonths(fromMonth, i);
    let total = 0;
    const finishing: string[] = [];
    for (const o of obligations) {
      if (!o.active || !dueInMonth(o, month)) continue;
      total += o.amount ?? 0;
      if (lastMonth(o) === month) finishing.push(o.id);
    }
    out.push({ month, total, finishing });
  }
  return out;
}

/** What a running bill or subscription costs in a year (it is charged monthly). Null when it varies. */
export function yearlyCost(o: Pick<Terms, 'amount'>): number | null {
  return o.amount == null ? null : o.amount * 12;
}

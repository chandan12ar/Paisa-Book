/**
 * Monthly budget wallet (CLAUDE.md §11, kept close to v15).
 * - base(month): that month's own amount, else the 'default' amount, else none.
 * - With rollover on, only a surplus carries forward (an overspend never reduces next month),
 *   and the chain looks back at most 24 months.
 */
import { addMonths } from '../emi/schedule';

export const ROLLOVER_CAP_MONTHS = 24;

export interface BudgetEntry {
  month: string; // 'YYYY-MM' or 'default'
  amount: number;
  rollover: boolean;
}

export interface Wallet {
  month: string;
  base: number | null;
  carried: number;
  total: number | null;
  spent: number;
  left: number | null;
  rollover: boolean;
}

function entryFor(budgets: readonly BudgetEntry[], month: string): BudgetEntry | null {
  return budgets.find((b) => b.month === month) ?? budgets.find((b) => b.month === 'default') ?? null;
}

export function baseBudget(budgets: readonly BudgetEntry[], month: string): number | null {
  return entryFor(budgets, month)?.amount ?? null;
}

/** spentByMonth: spend that counts against the budget, by 'YYYY-MM'. */
/** since: 'YYYY-MM' when carry-over was turned on; earlier months never add to the carry. */
export function wallet(
  budgets: readonly BudgetEntry[],
  spentByMonth: ReadonlyMap<string, number>,
  month: string,
  since?: string | null,
): Wallet {
  const entry = entryFor(budgets, month);
  const spent = spentByMonth.get(month) ?? 0;
  if (!entry) return { month, base: null, carried: 0, total: null, spent, left: null, rollover: false };
  let carried = 0;
  if (entry.rollover) {
    // Walk forward from 24 months back, carrying only surplus while each month has a budget with rollover on.
    let carry = 0;
    for (let i = ROLLOVER_CAP_MONTHS; i >= 1; i--) {
      const m = addMonths(month, -i);
      const e = entryFor(budgets, m);
      const hadActivity = spentByMonth.has(m) || budgets.some((b) => b.month === m);
      if (!e || !e.rollover || !hadActivity || (since && m < since)) {
        carry = 0;
        continue;
      }
      carry = Math.max(0, e.amount + carry - (spentByMonth.get(m) ?? 0));
    }
    carried = carry;
  }
  const total = entry.amount + carried;
  return { month, base: entry.amount, carried, total, spent, left: total - spent, rollover: entry.rollover };
}

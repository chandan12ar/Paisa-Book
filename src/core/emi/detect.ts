/** Suggest new obligations from history (CLAUDE.md §10.6). Pure. */
import { monthOf, type ISODate } from '../dates';
import { addMonths } from './schedule';

export interface HistoryDebit {
  id: string;
  date: ISODate;
  amount: number;
  payMethod: string;
  accountId: string | null;
  merchantKey: string | null;
  merchantName: string | null;
  emiInstalmentId: string | null;
}

export interface Suggestion {
  type: 'emi' | 'subscription';
  merchantKey: string;
  name: string;
  amount: number;
  dueDay: number;
  accountId: string | null;
  mandate: 'nach' | 'manual';
  seen: number;
  lastDate: ISODate;
}

export interface PriceChange {
  merchantKey: string;
  name: string;
  from: number;
  to: number;
  date: ISODate;
}

const within = (a: number, b: number, pct: number) => Math.abs(a - b) <= Math.max(a, b) * pct;

/**
 * - AutoPay/NACH debits with about the same amount (±2%) from the same merchant in 2 consecutive months → EMI.
 * - Other debits of exactly the same amount from the same merchant in ≥ 2 consecutive months → subscription.
 * Merchants already linked to an obligation (`knownKeys`) or already matched to an instalment are skipped.
 */
export function detectRecurring(
  debits: HistoryDebit[],
  knownKeys: Set<string>,
): { suggestions: Suggestion[]; priceChanges: PriceChange[] } {
  const byKey = new Map<string, HistoryDebit[]>();
  for (const d of debits) {
    if (!d.merchantKey || d.emiInstalmentId || knownKeys.has(d.merchantKey)) continue;
    byKey.set(d.merchantKey, [...(byKey.get(d.merchantKey) ?? []), d]);
  }
  const suggestions: Suggestion[] = [];
  const priceChanges: PriceChange[] = [];
  for (const [key, list] of byKey) {
    list.sort((a, b) => a.date.localeCompare(b.date));
    // one debit per month (the largest), so a split payment doesn't look like a cadence
    const perMonth = new Map<string, HistoryDebit>();
    for (const d of list) {
      const m = monthOf(d.date);
      const cur = perMonth.get(m);
      if (!cur || d.amount > cur.amount) perMonth.set(m, d);
    }
    const months = [...perMonth.keys()].sort();
    let run: HistoryDebit[] = [];
    let best: HistoryDebit[] = [];
    for (const m of months) {
      const d = perMonth.get(m)!;
      const prev = run[run.length - 1];
      const isMandate = d.payMethod === 'nach';
      const fits =
        prev &&
        addMonths(monthOf(prev.date), 1) === m &&
        (isMandate ? within(prev.amount, d.amount, 0.02) : prev.amount === d.amount);
      run = fits ? [...run, d] : [d];
      if (run.length >= best.length) best = run;
      if (
        prev &&
        addMonths(monthOf(prev.date), 1) === m &&
        !isMandate &&
        prev.amount !== d.amount &&
        run.length === 1
      ) {
        if (Math.abs(d.amount - prev.amount) > prev.amount * 0.05)
          priceChanges.push({
            merchantKey: key,
            name: d.merchantName ?? key,
            from: prev.amount,
            to: d.amount,
            date: d.date,
          });
      }
    }
    if (best.length < 2) continue;
    const last = best[best.length - 1]!;
    const mandate = best.every((d) => d.payMethod === 'nach');
    const days = best.map((d) => Number(d.date.slice(8, 10))).sort((a, b) => a - b);
    suggestions.push({
      type: mandate ? 'emi' : 'subscription',
      merchantKey: key,
      name: last.merchantName ?? key,
      amount: last.amount,
      dueDay: days[Math.floor(days.length / 2)]!,
      accountId: last.accountId,
      mandate: mandate ? 'nach' : 'manual',
      seen: best.length,
      lastDate: last.date,
    });
  }
  return { suggestions, priceChanges };
}

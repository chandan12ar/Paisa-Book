/** Dedupe/merge, self-transfer and refund pairing (CLAUDE.md §8.6). Pure functions over recent ledger rows. */
import { diffDays, type ISODate } from '../dates';
import { instantOf } from './normalise';

export interface LedgerRow {
  id: string;
  date: ISODate;
  time: string | null;
  amount: number;
  direction: 'debit' | 'credit';
  kind: string;
  accountId: string | null;
  merchantKey: string | null;
  reference: string | null;
  linkedTxnId: string | null;
}

export interface Candidate {
  date: ISODate;
  time: string | null;
  amount: number;
  direction: 'debit' | 'credit';
  accountId: string | null;
  merchantKey: string | null;
  reference: string | null;
}

const MIN = 60_000;

function minutesApart(
  a: { date: ISODate; time: string | null },
  b: { date: ISODate; time: string | null },
): number | null {
  if (!a.time || !b.time) return null;
  return Math.abs(instantOf(a.date, a.time) - instantOf(b.date, b.time)) / MIN;
}

/**
 * Same money movement seen twice (bank SMS + PhonePe notification, or the same SMS pasted twice with
 * different spacing): same reference, or same amount + direction + account (or one unknown) within 3 minutes.
 */
export function findMerge(c: Candidate, recent: LedgerRow[]): LedgerRow | null {
  if (c.reference) {
    const byRef = recent.find(
      (r) => r.reference && r.reference === c.reference && r.direction === c.direction && r.amount === c.amount,
    );
    if (byRef) return byRef;
  }
  return (
    recent.find((r) => {
      if (r.amount !== c.amount || r.direction !== c.direction) return false;
      if (r.accountId && c.accountId && r.accountId !== c.accountId) return false;
      if (r.reference && c.reference && r.reference !== c.reference) return false;
      const gap = minutesApart(r, c);
      return gap !== null && gap <= 3;
    }) ?? null
  );
}

/**
 * Money moved between two of the user's own accounts: opposite directions, different own accounts,
 * same amount, within 30 minutes (or same reference).
 */
export function findTransferPair(c: Candidate, recent: LedgerRow[], ownAccountIds: Set<string>): LedgerRow | null {
  if (!c.accountId || !ownAccountIds.has(c.accountId)) return null;
  return (
    recent.find((r) => {
      if (r.direction === c.direction || r.amount !== c.amount) return false;
      if (!r.accountId || r.accountId === c.accountId || !ownAccountIds.has(r.accountId)) return false;
      if (r.kind === 'transfer' || r.linkedTxnId) return false;
      if (c.reference && r.reference === c.reference) return true;
      const gap = minutesApart(r, c);
      return gap !== null && gap <= 30;
    }) ?? null
  );
}

/** Original debit for a refund: same merchant or reference, amount ≥ refund, within 45 days before. Exact amount wins, then newest. */
export function findRefundOriginal(c: Candidate, recent: LedgerRow[]): LedgerRow | null {
  const options = recent.filter((r) => {
    if (r.direction !== 'debit' || r.amount < c.amount || r.kind === 'transfer') return false;
    const age = diffDays(r.date, c.date);
    if (age < 0 || age > 45) return false;
    const sameRef = Boolean(c.reference && r.reference === c.reference);
    const sameMerchant = Boolean(c.merchantKey && r.merchantKey && merchantsOverlap(c.merchantKey, r.merchantKey));
    return sameRef || sameMerchant;
  });
  options.sort((a, b) => Number(b.amount === c.amount) - Number(a.amount === c.amount) || b.date.localeCompare(a.date));
  return options[0] ?? null;
}

function merchantsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const word = (k: string) => k.split(/[@.\s]/)[0] ?? k;
  return word(a).length >= 3 && word(a) === word(b);
}

/** Non-EMI duplicate guard: same merchant + amount within 10 minutes with different references. */
export function findPossibleDuplicate(c: Candidate, recent: LedgerRow[]): LedgerRow | null {
  if (c.direction !== 'debit' || !c.merchantKey) return null;
  return (
    recent.find((r) => {
      if (r.direction !== 'debit' || r.amount !== c.amount || r.merchantKey !== c.merchantKey) return false;
      if (c.reference && r.reference && c.reference === r.reference) return false;
      const gap = minutesApart(r, c);
      return gap !== null && gap <= 10;
    }) ?? null
  );
}

/** Matching a debit to an instalment (CLAUDE.md §10.3) and double-debit detection (§10.4). Pure. */
import { addDays } from '../dates';
import type { DebitCore, InstalmentCore, ObligationCore } from './types';

export const MATCH_THRESHOLD = 65;
const WINDOW_BEFORE = 5;
const WINDOW_AFTER = 7;

export interface Candidate {
  obligation: ObligationCore;
  instalment: InstalmentCore;
}

/** Words a lender/obligation name contributes as default match keywords ("Bajaj Finance Ltd" → bajaj, finance). */
export function defaultKeywords(name: string, lender: string | null): string[] {
  const stop = new Set([
    'ltd',
    'limited',
    'pvt',
    'private',
    'the',
    'and',
    'emi',
    'loan',
    'india',
    'bank',
    'co',
    'services',
  ]);
  const words = `${lender ?? ''} ${name}`
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  return [...new Set(words)];
}

/** Score table. Returns null when the debit can't be this instalment at all (amount or date). */
export function scoreMatch(d: DebitCore, o: ObligationCore, i: InstalmentCore): number | null {
  const expected = i.amount ?? o.amount;
  if (expected == null) return null;
  if (d.date < addDays(i.dueDate, -WINDOW_BEFORE) || d.date > addDays(i.dueDate, WINDOW_AFTER)) return null;
  let score: number;
  const diff = Math.abs(d.amount - expected);
  if (diff === 0) score = 50;
  else if (diff <= Math.max(Math.round(expected * 0.01), 1000)) score = 35;
  else return null;
  const text = d.text.toLowerCase();
  const kws = o.matchKeywords.length ? o.matchKeywords : defaultKeywords(o.name, o.lender);
  if (kws.some((k) => k && text.includes(k.toLowerCase()))) score += 30;
  const autoChannel =
    d.payMethod === 'nach' ||
    (o.mandate === 'si_card' && d.payMethod === 'card') ||
    (o.mandate === 'upi_autopay' && d.payMethod === 'upi');
  if (o.mandate !== 'manual' && autoChannel) score += 15;
  if (o.debitAccountId && d.accountId === o.debitAccountId) score += 15;
  return score;
}

export type MatchResult =
  | { kind: 'none' }
  | { kind: 'paid'; candidate: Candidate; score: number }
  | { kind: 'double'; candidate: Candidate; score: number }
  | { kind: 'ambiguous'; candidates: Candidate[]; score: number };

/**
 * Best instalment for a debit. Open instalments (upcoming/due/missed) are preferred; a debit that only
 * fits an instalment that is already paid is a possible double debit. Ties → ambiguous (needs review).
 */
export function matchDebit(d: DebitCore, candidates: Candidate[]): MatchResult {
  const scored = candidates
    .filter((c) => c.obligation.active && !c.instalment.paidTxnIds.includes(d.id))
    .map((c) => ({ c, s: scoreMatch(d, c.obligation, c.instalment) }))
    .filter((x): x is { c: Candidate; s: number } => x.s != null && x.s >= MATCH_THRESHOLD);
  const open = scored.filter((x) => ['upcoming', 'due', 'missed'].includes(x.c.instalment.status));
  const pool = open.length
    ? open
    : scored.filter((x) => x.c.instalment.status === 'paid' || x.c.instalment.status === 'double_debited');
  if (!pool.length) return { kind: 'none' };
  const best = Math.max(...pool.map((x) => x.s));
  const top = pool.filter((x) => x.s === best);
  if (top.length > 1) {
    // Same obligation, two open months (e.g. a late payment): take the earliest open one.
    const sameObl = top.every((x) => x.c.obligation.id === top[0]!.c.obligation.id);
    if (!sameObl) return { kind: 'ambiguous', candidates: top.map((x) => x.c), score: best };
    top.sort((a, b) => a.c.instalment.dueDate.localeCompare(b.c.instalment.dueDate));
  }
  const pick = top[0]!;
  return open.length
    ? { kind: 'paid', candidate: pick.c, score: best }
    : { kind: 'double', candidate: pick.c, score: best };
}

/** Generic duplicate guard (non-EMI): same merchant text, same amount, within 10 minutes, different references. */
export function possibleDuplicates(debits: (DebitCore & { merchantKey: string | null })[]): [string, string][] {
  const pairs: [string, string][] = [];
  const mins = (d: DebitCore) => {
    const [h, m] = (d.time ?? '').split(':').map(Number);
    return h == null || m == null || Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
  };
  for (let a = 0; a < debits.length; a++) {
    for (let b = a + 1; b < debits.length; b++) {
      const x = debits[a]!;
      const y = debits[b]!;
      if (!x.merchantKey || x.merchantKey !== y.merchantKey || x.amount !== y.amount || x.date !== y.date) continue;
      if (x.reference && y.reference && x.reference === y.reference) continue;
      const mx = mins(x);
      const my = mins(y);
      if (mx == null || my == null || Math.abs(mx - my) > 10) continue;
      pairs.push([x.id, y.id]);
    }
  }
  return pairs;
}

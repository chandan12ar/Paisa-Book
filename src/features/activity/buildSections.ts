import { matchesQuery, isEmptyQuery, type ParsedQuery } from '../../core/search/query';
import { countsAsSpend, type TxnView } from '../../data/repos/transactions';

export type ActivityFilter = 'all' | 'review' | 'spend' | 'income' | 'transfers' | 'emi';

export const ACTIVITY_FILTERS: readonly ActivityFilter[] = ['all', 'review', 'spend', 'income', 'emi', 'transfers'];

export function isActivityFilter(x: unknown): x is ActivityFilter {
  return typeof x === 'string' && (ACTIVITY_FILTERS as readonly string[]).includes(x);
}

export type ActivityItem =
  | { type: 'header'; key: string; date: string; spent: number; received: number; count: number }
  | { type: 'row'; key: string; txn: TxnView };

export interface Lookup {
  categoryName: (id: string | null) => string;
  accountLabel: (id: string | null) => string;
}

export interface SectionOptions {
  /** Only entries in this category. null/undefined = any category. */
  categoryId?: string | null;
}

export interface ActivitySummary {
  /** Paise that count as spending (same rule as the day headers). */
  spent: number;
  /** Paise received: credits that are not transfers or refunds. */
  received: number;
  /** Rows in the list. */
  entries: number;
}

export function passesFilter(t: TxnView, f: ActivityFilter): boolean {
  switch (f) {
    case 'review':
      return t.reviewStatus === 'needs_review';
    case 'spend':
      return countsAsSpend(t);
    case 'income':
      return t.direction === 'credit' && t.kind !== 'transfer';
    case 'transfers':
      return t.kind === 'transfer' || t.kind === 'card_payment';
    case 'emi':
      return t.kind === 'emi';
    default:
      return true;
  }
}

/** Money that came in and is not just a transfer between own accounts or a refund. */
export function countsAsReceived(t: Pick<TxnView, 'direction' | 'kind'>): boolean {
  return t.direction === 'credit' && t.kind !== 'transfer' && t.kind !== 'refund';
}

function matchesSearch(t: TxnView, q: ParsedQuery, lookup: Lookup): boolean {
  const hay = [
    t.merchantName,
    t.merchantRaw,
    t.note,
    lookup.categoryName(t.categoryId),
    lookup.accountLabel(t.accountId),
    ...t.tags,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return matchesQuery(
    {
      date: t.date,
      amount: t.amount,
      tags: t.tags,
      haystack: hay,
      accountHaystack: lookup.accountLabel(t.accountId).toLowerCase(),
    },
    q,
  );
}

/**
 * Flat list for FlashList: a header per day (with that day's spend, money received and entry count) followed
 * by its rows. Input is newest first, as listTxns returns it.
 */
export function buildSections(
  txns: TxnView[],
  filter: ActivityFilter,
  q: ParsedQuery,
  lookup: Lookup,
  opts: SectionOptions = {},
): ActivityItem[] {
  const out: ActivityItem[] = [];
  let header: Extract<ActivityItem, { type: 'header' }> | null = null;
  const empty = isEmptyQuery(q);
  const categoryId = opts.categoryId ?? null;
  for (const t of txns) {
    if (!passesFilter(t, filter)) continue;
    if (categoryId && t.categoryId !== categoryId) continue;
    if (!empty && !matchesSearch(t, q, lookup)) continue;
    if (!header || header.date !== t.date) {
      header = { type: 'header', key: `h-${t.date}`, date: t.date, spent: 0, received: 0, count: 0 };
      out.push(header);
    }
    if (countsAsSpend(t)) header.spent += t.amount;
    else if (countsAsReceived(t)) header.received += t.amount;
    header.count += 1;
    out.push({ type: 'row', key: t.id, txn: t });
  }
  return out;
}

/** Totals for what the list shows (the month with the current filter, category and search applied). */
export function summarise(items: ActivityItem[]): ActivitySummary {
  const s: ActivitySummary = { spent: 0, received: 0, entries: 0 };
  for (const i of items) {
    if (i.type !== 'header') continue;
    s.spent += i.spent;
    s.received += i.received;
    s.entries += i.count;
  }
  return s;
}

/** Positions of the day headers, for FlashList's stickyHeaderIndices. */
export function headerIndices(items: ActivityItem[]): number[] {
  const out: number[] = [];
  items.forEach((i, n) => {
    if (i.type === 'header') out.push(n);
  });
  return out;
}

/** First and last day to ask the database for, for a month 'YYYY-MM' (dates compare as strings). */
export function monthRange(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: `${month}-31` };
}

import { matchesQuery, isEmptyQuery, type ParsedQuery } from '../../core/search/query';
import { countsAsSpend, type TxnView } from '../../data/repos/transactions';

export type ActivityFilter = 'all' | 'review' | 'spend' | 'income' | 'transfers' | 'emi';

export type ActivityItem =
  | { type: 'header'; key: string; date: string; spent: number; received: number }
  | { type: 'row'; key: string; txn: TxnView };

export interface Lookup {
  categoryName: (id: string | null) => string;
  accountLabel: (id: string | null) => string;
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

/** Flat list for FlashList: a header per day (with that day's spend) followed by its rows. */
export function buildSections(txns: TxnView[], filter: ActivityFilter, q: ParsedQuery, lookup: Lookup): ActivityItem[] {
  const out: ActivityItem[] = [];
  let header: Extract<ActivityItem, { type: 'header' }> | null = null;
  const empty = isEmptyQuery(q);
  for (const t of txns) {
    if (!passesFilter(t, filter)) continue;
    if (!empty) {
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
      if (
        !matchesQuery(
          {
            date: t.date,
            amount: t.amount,
            tags: t.tags,
            haystack: hay,
            accountHaystack: lookup.accountLabel(t.accountId).toLowerCase(),
          },
          q,
        )
      )
        continue;
    }
    if (!header || header.date !== t.date) {
      header = { type: 'header', key: `h-${t.date}`, date: t.date, spent: 0, received: 0 };
      out.push(header);
    }
    if (countsAsSpend(t)) header.spent += t.amount;
    else if (t.direction === 'credit' && t.kind !== 'transfer' && t.kind !== 'refund') header.received += t.amount;
    out.push({ type: 'row', key: t.id, txn: t });
  }
  return out;
}

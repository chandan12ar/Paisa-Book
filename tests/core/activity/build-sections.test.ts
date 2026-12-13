import { parseQuery } from '../../../src/core/search/query';
import type { TxnView } from '../../../src/data/repos/transactions';
import {
  buildSections,
  countsAsReceived,
  headerIndices,
  isActivityFilter,
  monthRange,
  passesFilter,
  summarise,
  type ActivityItem,
} from '../../../src/features/activity/buildSections';

let n = 0;
function txn(over: Partial<TxnView> = {}): TxnView {
  n += 1;
  return {
    id: `t${n}`,
    date: '2026-12-08',
    time: '15:39',
    amount: 10_000,
    direction: 'debit',
    kind: 'expense',
    accountId: 'acc_0042',
    merchantId: null,
    merchantName: `Test Shop ${n}`,
    isPerson: null,
    categoryId: 'cat_food',
    payMethod: 'upi',
    note: null,
    merchantRaw: null,
    tags: [],
    splitGroupId: null,
    source: 'manual',
    reference: 'TEST0001',
    linkedTxnId: null,
    emiInstalmentId: null,
    confidence: 1,
    reviewStatus: 'ok',
    excludedFromSpend: false,
    forWhom: null,
    taggedAt: null,
    deletedAt: null,
    createdAt: '2026-12-08T10:00:00Z',
    ...over,
  } as TxnView;
}

const lookup = {
  categoryName: (id: string | null) => ({ cat_food: 'Food', cat_travel: 'Travel' })[id ?? ''] ?? '',
  accountLabel: (id: string | null) => (id ? 'ICICI ··0042' : ''),
};
const none = parseQuery('');

const sample: TxnView[] = [
  txn({ id: 'a', date: '2026-12-08', amount: 25_000 }),
  txn({ id: 'b', date: '2026-12-08', amount: 500_000, direction: 'credit', kind: 'income', categoryId: 'cat_salary' }),
  txn({ id: 'c', date: '2026-12-08', amount: 100_000, kind: 'transfer', categoryId: null }),
  txn({ id: 'd', date: '2026-12-05', amount: 40_000, categoryId: 'cat_travel', reviewStatus: 'needs_review' }),
  txn({ id: 'e', date: '2026-12-05', amount: 3_000, direction: 'credit', kind: 'refund' }),
  txn({ id: 'f', date: '2026-12-01', amount: 12_000, excludedFromSpend: true }),
];

function rows(items: ActivityItem[]): string[] {
  return items.flatMap((i) => (i.type === 'row' ? [i.txn.id] : []));
}

describe('Activity list sections', () => {
  test('one header per day, with spent, received and entry count', () => {
    const items = buildSections(sample, 'all', none, lookup);
    const headers = items.filter((i) => i.type === 'header');
    expect(headers.map((h) => h.date)).toEqual(['2026-12-08', '2026-12-05', '2026-12-01']);
    expect(headers[0]).toMatchObject({ spent: 25_000, received: 500_000, count: 3 });
    // A refund is not "received" and the review entry still counts as spending.
    expect(headers[1]).toMatchObject({ spent: 40_000, received: 0, count: 2 });
    // Excluded from spend: listed but not counted.
    expect(headers[2]).toMatchObject({ spent: 0, received: 0, count: 1 });
  });

  test('summary adds up what the list shows', () => {
    expect(summarise(buildSections(sample, 'all', none, lookup))).toEqual({
      spent: 65_000,
      received: 500_000,
      entries: 6,
    });
    expect(summarise(buildSections(sample, 'spend', none, lookup))).toEqual({ spent: 65_000, received: 0, entries: 2 });
    expect(summarise([])).toEqual({ spent: 0, received: 0, entries: 0 });
  });

  test('category filter keeps only that category and combines with the chip filter', () => {
    expect(rows(buildSections(sample, 'all', none, lookup, { categoryId: 'cat_travel' }))).toEqual(['d']);
    expect(rows(buildSections(sample, 'review', none, lookup, { categoryId: 'cat_food' }))).toEqual([]);
    expect(rows(buildSections(sample, 'all', none, lookup, { categoryId: null }))).toHaveLength(6);
  });

  test('search matches category names and merchants', () => {
    expect(rows(buildSections(sample, 'all', parseQuery('travel'), lookup))).toEqual(['d']);
    expect(rows(buildSections(sample, 'all', parseQuery('nothing-like-this'), lookup))).toEqual([]);
  });

  test('sticky header positions point at the day headers', () => {
    const items = buildSections(sample, 'all', none, lookup);
    const idx = headerIndices(items);
    expect(idx).toEqual([0, 4, 7]);
    for (const i of idx) expect(items[i]!.type).toBe('header');
    expect(headerIndices([])).toEqual([]);
  });

  test('filters', () => {
    const [a, b, c, d, e] = sample as [TxnView, TxnView, TxnView, TxnView, TxnView];
    expect(passesFilter(d, 'review')).toBe(true);
    expect(passesFilter(a, 'review')).toBe(false);
    expect(passesFilter(b, 'income')).toBe(true);
    expect(passesFilter(c, 'transfers')).toBe(true);
    expect(passesFilter(txn({ kind: 'emi' }), 'emi')).toBe(true);
    expect(countsAsReceived(b)).toBe(true);
    expect(countsAsReceived(e)).toBe(false);
    expect(countsAsReceived(c)).toBe(false);
  });

  test('route params are checked before use', () => {
    expect(isActivityFilter('review')).toBe(true);
    expect(isActivityFilter('nope')).toBe(false);
    expect(isActivityFilter(undefined)).toBe(false);
  });

  test('month range covers the whole month whatever its length', () => {
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-31' });
    const days = ['2026-02-01', '2026-02-28', '2026-11-30', '2026-12-31'];
    const { from, to } = monthRange('2026-12');
    expect(days.filter((d) => d >= from && d <= to)).toEqual(['2026-12-31']);
    expect('2027-01-01' > to).toBe(true);
  });
});

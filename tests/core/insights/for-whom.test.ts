import { monthInsights, type InsightTxn } from '../../../src/core/insights/compute';
import {
  anyTagged,
  spendByCategoryWho,
  spendByWho,
  whoBuckets,
  type WhoRow,
} from '../../../src/core/insights/for-whom';

const row = (o: Partial<WhoRow>): WhoRow => ({
  date: '2026-12-05',
  amount: 100_00,
  direction: 'debit',
  kind: 'expense',
  categoryId: 'cat_food_self',
  forWhom: null,
  spend: true,
  ...o,
});

const cats = [
  { id: 'cat_food_self', name: 'Food – Self' },
  { id: 'cat_food_friends', name: 'Food – Friends' },
  { id: 'cat_gifts', name: 'Gifts' },
];

describe('for whom figures', () => {
  const rows: WhoRow[] = [
    row({ forWhom: 'self', amount: 300_00 }),
    row({ categoryId: 'cat_food_friends', forWhom: 'friends', amount: 1200_00 }),
    row({ categoryId: 'cat_food_friends', forWhom: 'friends', amount: 200_00, direction: 'credit', kind: 'refund' }),
    row({ categoryId: 'cat_gifts', forWhom: 'family', amount: 500_00 }),
    row({ categoryId: 'cat_gifts', amount: 50_00 }),
    row({ amount: 999_00, date: '2026-11-30', forWhom: 'friends' }),
    row({ amount: 70_00, spend: false, kind: 'transfer', forWhom: 'other' }),
  ];

  it('splits the month by who it was for, refunds included', () => {
    expect(spendByWho(rows, '2026-12')).toEqual([
      { who: 'self', amount: 300_00, count: 1 },
      { who: 'family', amount: 500_00, count: 1 },
      { who: 'friends', amount: 1000_00, count: 1 },
      { who: 'untagged', amount: 50_00, count: 1 },
    ]);
    expect(anyTagged(spendByWho(rows, '2026-12'))).toBe(true);
    expect(anyTagged(spendByWho([row({})], '2026-12'))).toBe(false);
  });

  it('splits each category, counting the three food categories as Food', () => {
    const g = spendByCategoryWho(rows, '2026-12', cats);
    expect(g.map((x) => [x.label, x.total])).toEqual([
      ['Food', 1300_00],
      ['Gifts', 550_00],
    ]);
    expect(g[0]!.byWho).toEqual([
      { who: 'self', amount: 300_00, count: 1 },
      { who: 'friends', amount: 1000_00, count: 1 },
    ]);
  });

  it('a refund that drives a bucket below zero still lowers the totals (shown clamped)', () => {
    // A 300 refund for friends whose payment was in November: the friends bucket is -300 this month.
    const rs: WhoRow[] = [
      row({ forWhom: 'self', amount: 1000_00 }),
      row({ forWhom: 'friends', amount: 300_00, direction: 'credit', kind: 'refund' }),
    ];
    const b = whoBuckets(rs, '2026-12');
    expect(b.shares).toEqual([{ who: 'self', amount: 1000_00, count: 1 }]); // display: no negative bar
    expect(b.total).toBe(700_00); // the refund still comes off
    const g = spendByCategoryWho(rs, '2026-12', cats);
    expect(g).toEqual([
      { key: 'food', label: 'Food', total: 700_00, byWho: [{ who: 'self', amount: 1000_00, count: 1 }] },
    ]);
  });

  it('is part of the month insights', () => {
    const tx = (o: Partial<InsightTxn>): InsightTxn => ({
      date: '2026-12-05',
      amount: 100_00,
      direction: 'debit',
      kind: 'expense',
      categoryId: 'cat_gifts',
      merchantId: null,
      merchantName: null,
      isPerson: null,
      spend: true,
      ...o,
    });
    const ins = monthInsights([tx({ forWhom: 'family' }), tx({})], '2026-12');
    expect(ins.byWho).toEqual([
      { who: 'family', amount: 100_00, count: 1 },
      { who: 'untagged', amount: 100_00, count: 1 },
    ]);
  });
});

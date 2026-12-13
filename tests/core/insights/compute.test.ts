import { changePct, monthInsights, type InsightTxn } from '../../../src/core/insights/compute';

const tx = (o: Partial<InsightTxn>): InsightTxn => ({
  date: '2026-12-07',
  amount: 10000,
  direction: 'debit',
  kind: 'expense',
  categoryId: 'cat_food_self',
  merchantId: 'm1',
  merchantName: 'Chai Point',
  isPerson: false,
  spend: true,
  ...o,
});

describe('insights', () => {
  const rows: InsightTxn[] = [
    tx({}),
    tx({ amount: 30000, categoryId: 'cat_travel', merchantId: 'm2', merchantName: 'Metro' }),
    tx({
      date: '2026-12-08',
      amount: 5000,
      merchantId: 'p1',
      merchantName: 'Ravi',
      isPerson: true,
      categoryId: 'cat_people',
    }),
    tx({
      direction: 'credit',
      kind: 'income',
      amount: 5000000,
      spend: false,
      categoryId: 'cat_income',
      merchantId: null,
    }),
    tx({ kind: 'transfer', amount: 999999, spend: false }),
    tx({ date: '2026-11-10', amount: 20000 }),
    tx({ date: '2026-07-01', amount: 77777 }), // first month of the 6-month trend
  ];
  const r = monthInsights(rows, '2026-12');

  it('totals match the spend rule', () => {
    expect(r.spent).toBe(45000);
    expect(r.earned).toBe(5000000);
    expect(r.kept).toBe(5000000 - 45000);
    expect(r.byCategory.reduce((s, c) => s + c.amount, 0)).toBe(r.spent);
  });

  it('spends each day on its own day, and the days add up to the month', () => {
    expect(r.byDay).toHaveLength(31);
    expect(r.byDay[6]).toBe(40000); // 7 Dec: Chai Point + Metro
    expect(r.byDay[7]).toBe(5000); // 8 Dec: Ravi
    expect(r.byDay.reduce((a, b) => a + b, 0)).toBe(r.spent);
  });

  it('carries income in the trend', () => {
    expect(r.trend[5]!.earned).toBe(5000000);
    expect(r.trend[4]!.earned).toBe(0);
  });

  it('takes a refund off its own day', () => {
    const withRefund = monthInsights(
      [...rows, tx({ date: '2026-12-08', direction: 'credit', kind: 'refund', amount: 2000, spend: false })],
      '2026-12',
    );
    expect(withRefund.byDay[7]).toBe(3000);
    expect(withRefund.byDay.reduce((a, b) => a + b, 0)).toBe(withRefund.spent);
  });

  it('gives February 28 days', () => {
    expect(monthInsights([], '2027-02').byDay).toHaveLength(28);
  });

  it('sorts categories and carries last month', () => {
    expect(r.byCategory.map((c) => c.key)).toEqual(['cat_travel', 'cat_food_self', 'cat_people']);
    expect(r.byCategory.find((c) => c.key === 'cat_food_self')!.prev).toBe(20000);
  });

  it('builds a 6-month trend', () => {
    expect(r.trend.map((x) => x.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(r.trend[0]!.spent).toBe(77777);
    expect(r.trend[5]!.spent).toBe(45000);
  });

  it('keeps people apart from shops', () => {
    expect(r.topMerchants.map((m) => m.name)).toEqual(['Metro', 'Chai Point']);
    expect(r.people).toEqual([{ key: 'p1', name: 'Ravi', paid: 5000, received: 0 }]);
  });

  it('weekday and biggest', () => {
    expect(r.weekday[0]).toBe(40000); // 7 Dec 2026 is a Monday
    expect(r.weekday[1]).toBe(5000);
    expect(r.biggest!.amount).toBe(30000);
    expect(changePct(150, 100)).toBe(50);
    expect(changePct(1, 0)).toBeNull();
  });
});

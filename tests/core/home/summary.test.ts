import type { TxnView } from '../../../src/data/repos/transactions';
import { monthSummary, prevMonthStart } from '../../../src/features/home/summary';

const tx = (p: Partial<TxnView>): TxnView =>
  ({
    id: Math.random().toString(),
    date: '2026-12-05',
    amount: 100,
    direction: 'debit',
    kind: 'expense',
    excludedFromSpend: false,
    deletedAt: null,
    categoryId: 'cat_food_self',
    ...p,
  }) as TxnView;

describe('monthSummary', () => {
  it('counts spend and income for the month and compares with last month to date', () => {
    const s = monthSummary(
      [
        tx({ amount: 30000 }),
        tx({ amount: 20000, categoryId: 'cat_travel' }),
        tx({ amount: 5000, kind: 'transfer' }), // not spend
        tx({ amount: 9000, excludedFromSpend: true }),
        tx({ amount: 100000, direction: 'credit', kind: 'income' }),
        tx({ amount: 7000, date: '2026-11-10' }), // last month, within the same days
        tx({ amount: 8000, date: '2026-11-20' }), // last month, after today's day number
        tx({ amount: 1000, deletedAt: '2026-12-06T00:00:00Z' }),
      ],
      '2026-12-13',
    );
    expect(s.spent).toBe(50000);
    expect(s.received).toBe(100000);
    expect(s.lastMonthToDate).toBe(7000);
    expect(s.topCategories[0]).toEqual({ categoryId: 'cat_food_self', amount: 30000 });
  });
  it('rolls back across the year boundary', () => {
    expect(prevMonthStart('2027-01-15')).toBe('2026-12-01');
  });
});

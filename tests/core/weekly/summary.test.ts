import type { TxnView } from '../../../src/data/repos/transactions';
import { weekSummary } from '../../../src/features/weekly/summary';

const tx = (p: Partial<TxnView>): TxnView =>
  ({
    id: Math.random().toString(),
    date: '2026-12-10',
    amount: 100,
    direction: 'debit',
    kind: 'expense',
    excludedFromSpend: false,
    deletedAt: null,
    categoryId: 'cat_food_self',
    ...p,
  }) as TxnView;

it('summarises a week against the one before', () => {
  const s = weekSummary(
    [
      tx({ amount: 50000, date: '2026-12-13' }),
      tx({ amount: 20000, date: '2026-12-07', categoryId: 'cat_travel' }),
      tx({ amount: 30000, date: '2026-12-06' }),
      tx({ amount: 99999, date: '2026-11-29' }),
      tx({ amount: 400000, direction: 'credit', kind: 'income', date: '2026-12-08' }),
    ],
    '2026-12-13',
  );
  expect(s.from).toBe('2026-12-07');
  expect(s.spent).toBe(70000);
  expect(s.prevSpent).toBe(30000);
  expect(s.received).toBe(400000);
  expect(s.biggest?.amount).toBe(50000);
  expect(s.byDay).toHaveLength(7);
  expect(s.byDay[6]).toEqual({ date: '2026-12-13', amount: 50000 });
});

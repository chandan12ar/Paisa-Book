import type { TxnView } from '../../../src/data/repos/transactions';
import {
  buildHomeMonth,
  dailyAverage,
  daysElapsedIn,
  dueTotal,
  foldCategories,
  leftThisMonth,
  monthDelta,
  monthEnd,
  monthRange,
  monthTitle,
  monthTotals,
  spendUpTo,
  upcomingDues,
} from '../../../src/features/home/summary';

let n = 0;
const tx = (p: Partial<TxnView>): TxnView =>
  ({
    id: `t${++n}`,
    date: '2026-12-05',
    amount: 100,
    direction: 'debit',
    kind: 'expense',
    excludedFromSpend: false,
    deletedAt: null,
    categoryId: 'cat_food_self',
    ...p,
  }) as TxnView;

describe('month bounds', () => {
  it('ends each month on its real last day, leap years included', () => {
    expect(monthEnd('2026-12')).toBe('2026-12-31');
    expect(monthEnd('2026-11')).toBe('2026-11-30');
    expect(monthEnd('2028-02')).toBe('2028-02-29');
    expect(monthEnd('2027-02')).toBe('2027-02-28');
    expect(monthRange('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });

  it('counts the days that have started', () => {
    expect(daysElapsedIn('2026-12', '2026-12-13')).toBe(13);
    expect(daysElapsedIn('2026-11', '2026-12-13')).toBe(30);
    expect(daysElapsedIn('2027-01', '2026-12-13')).toBe(0);
  });

  it('titles Home with the greeting on this month and the month name otherwise', () => {
    expect(monthTitle('2026-12', '2026-12-13', 'Good evening')).toBe('Good evening');
    expect(monthTitle('2026-11', '2026-12-13', 'Good evening')).toBe('November');
    expect(monthTitle('2025-11', '2026-12-13', 'Good evening')).toBe('November 2025');
  });
});

describe('monthTotals', () => {
  it('splits spend, income and EMIs, counts entries and spend per day', () => {
    const s = monthTotals(
      [
        tx({ amount: 30000, date: '2026-12-01' }),
        tx({ amount: 20000, date: '2026-12-01', categoryId: 'cat_travel' }),
        tx({ amount: 5000, date: '2026-12-31', categoryId: null }),
        tx({ amount: 7000, kind: 'transfer' }), // money moved: not spend
        tx({ amount: 9000, excludedFromSpend: true }),
        tx({ amount: 300000, kind: 'emi' }), // EMIs are not spending by default
        tx({ amount: 100000, direction: 'credit', kind: 'income' }),
        tx({ amount: 1000, deletedAt: '2026-12-06T00:00:00Z' }),
        tx({ amount: 4000, date: '2026-11-30' }), // another month
      ],
      '2026-12',
    );
    expect(s.spent).toBe(55000);
    expect(s.received).toBe(100000);
    expect(s.emiPaid).toBe(300000);
    expect(s.count).toBe(7);
    expect(s.daily).toHaveLength(31);
    expect(s.daily[0]).toBe(50000);
    expect(s.daily[30]).toBe(5000);
    expect(s.byCategory).toEqual([
      { categoryId: 'cat_food_self', amount: 30000 },
      { categoryId: 'cat_travel', amount: 20000 },
      { categoryId: null, amount: 5000 },
    ]);
  });

  it('is all zeros for an empty month', () => {
    const s = monthTotals([], '2026-02');
    expect(s).toMatchObject({ spent: 0, received: 0, emiPaid: 0, count: 0, byCategory: [] });
    expect(s.daily).toEqual(new Array(28).fill(0));
  });
});

describe('comparison with last month', () => {
  const nov = [tx({ date: '2026-11-10', amount: 7000 }), tx({ date: '2026-11-20', amount: 8000 })];

  it('sums spend up to a day, or the whole month', () => {
    expect(spendUpTo(nov, '2026-11', 13)).toBe(7000);
    expect(spendUpTo(nov, '2026-11', null)).toBe(15000);
    expect(spendUpTo(nov, '2026-10', null)).toBe(0);
  });

  it('gives a rounded percent with a direction, and nothing to compare against zero', () => {
    expect(monthDelta(12000, 10000)).toEqual({ direction: 'up', pct: 20 });
    expect(monthDelta(7500, 10000)).toEqual({ direction: 'down', pct: 25 });
    expect(monthDelta(10010, 10000)).toEqual({ direction: 'same', pct: 0 });
    expect(monthDelta(5000, 0)).toBeNull();
    expect(monthDelta(0, 10000)).toEqual({ direction: 'down', pct: 100 });
  });

  it('compares this month with the same days of last month', () => {
    const v = buildHomeMonth([tx({ date: '2026-12-05', amount: 14000 })], nov, '2026-12', '2026-12-13');
    expect(v).toMatchObject({
      prevMonth: '2026-11',
      compare: 'same_days',
      prevSpent: 7000,
      daysElapsed: 13,
      daysInMonth: 31,
      average: Math.round(14000 / 13),
      delta: { direction: 'up', pct: 100 },
    });
  });

  it('compares a past month with the whole month before it, across the year boundary', () => {
    const dec = [tx({ date: '2026-12-20', amount: 20000 })];
    const v = buildHomeMonth([tx({ date: '2027-01-03', amount: 10000 })], dec, '2027-01', '2027-03-02');
    expect(v).toMatchObject({ prevMonth: '2026-12', compare: 'whole_month', prevSpent: 20000, daysElapsed: 31 });
    expect(v.delta).toEqual({ direction: 'down', pct: 50 });
  });
});

describe('daily average', () => {
  it('divides by the days so far and never by zero', () => {
    expect(dailyAverage(130000, 13)).toBe(10000);
    expect(dailyAverage(100, 3)).toBe(33);
    expect(dailyAverage(5000, 0)).toBe(0);
  });
});

describe('foldCategories (donut)', () => {
  const cats = (k: number) => Array.from({ length: k }, (_, i) => ({ categoryId: `c${i}`, amount: (k - i) * 100 }));

  it('keeps up to six categories as they are, biggest first, dropping zeros', () => {
    const f = foldCategories([...cats(6), { categoryId: 'zero', amount: 0 }]);
    expect(f.map((c) => c.key)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
  });

  it('folds the rest into Other after the top five', () => {
    const f = foldCategories(cats(9));
    expect(f).toHaveLength(6);
    expect(f.slice(0, 5).map((c) => c.key)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4']);
    expect(f[5]).toEqual({ key: 'other', categoryId: null, amount: 400 + 300 + 200 + 100, folded: 4 });
    expect(f.reduce((s, c) => s + c.amount, 0)).toBe(cats(9).reduce((s, c) => s + c.amount, 0));
  });

  it('names uncategorised spend', () => {
    expect(foldCategories([{ categoryId: null, amount: 500 }])).toEqual([
      { key: 'uncategorised', categoryId: null, amount: 500 },
    ]);
  });
});

describe('left and dues', () => {
  const due = (id: string, dueDate: string, amount: number | null) => ({
    id,
    obligationId: `o${id}`,
    name: `Loan ${id}`,
    dueDate,
    amount,
  });

  it('takes spend, EMIs paid and known dues off what came in', () => {
    expect(leftThisMonth({ received: 100000, spent: 30000, emiPaid: 20000, dueLeft: 10000 })).toBe(40000);
    expect(leftThisMonth({ received: 0, spent: 5000, emiPaid: 0, dueLeft: 0 })).toBe(-5000);
    expect(dueTotal([due('a', '2026-12-20', 3000), due('b', '2026-12-21', null)])).toBe(3000);
  });

  it('merges this month with the next 7 days once each, soonest first', () => {
    const a = due('a', '2026-12-28', 100);
    const b = due('b', '2026-12-15', 200);
    const c = due('c', '2027-01-02', 300);
    expect(upcomingDues([a, b], [a, c]).map((d) => d.id)).toEqual(['b', 'a', 'c']);
    expect(upcomingDues([a, b], [c], 2).map((d) => d.id)).toEqual(['b', 'a']);
    expect(upcomingDues([], [])).toEqual([]);
  });
});

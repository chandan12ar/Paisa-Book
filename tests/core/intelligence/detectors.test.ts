import {
  detectAll,
  detectCategorySpikes,
  detectFoodDelivery,
  detectFrontLoaded,
  detectLateNight,
  detectLentNotBack,
  detectLimits,
  detectOverIncome,
  detectSmallSpends,
  detectSubscriptions,
  detectWeekendSpike,
  type DetectInput,
} from '../../../src/core/intelligence/detectors';
import type { ReviewTxn } from '../../../src/core/intelligence/review';

const fmt = (p: number) => `₹${Math.round(p / 100)}`;
let n = 0;
const tx = (o: Partial<ReviewTxn>): ReviewTxn => ({
  id: `t${++n}`,
  date: '2026-12-05',
  amount: 10_000,
  direction: 'debit',
  kind: 'expense',
  categoryId: 'cat_shopping',
  merchantId: 'm1',
  merchantName: 'Test Shop',
  isPerson: false,
  spend: true,
  ...o,
});
const day = (d: number, month = '2026-12') => `${month}-${String(d).padStart(2, '0')}`;

const CATS = [
  { id: 'cat_food_self', name: 'Food – Self', group: 'Food & Drink', monthlyLimit: null },
  { id: 'cat_shopping', name: 'Shopping', group: 'Lifestyle', monthlyLimit: null },
  { id: 'cat_travel', name: 'Travel', group: 'Getting Around', monthlyLimit: 300_000 },
  { id: 'cat_rent', name: 'Rent', group: 'Home & Bills', monthlyLimit: null },
  { id: 'cat_savings', name: 'Savings / Investment', group: 'Money', monthlyLimit: null },
];

const input = (txns: ReviewTxn[], over: Partial<DetectInput> = {}): DetectInput => ({
  month: '2026-12',
  today: '2026-12-20',
  txns,
  categories: CATS,
  subscriptions: [],
  lent: [],
  ...over,
});

const swiggy = (d: number, amount = 40_000, month = '2026-12') =>
  tx({ date: day(d, month), amount, merchantId: 'sw', merchantName: 'Swiggy', categoryId: 'cat_food_self' });

describe('food delivery', () => {
  test('counts delivery orders and compares with the last 3 months', () => {
    const txns = [
      ...[1, 3, 5, 7, 9, 11].map((d) => swiggy(d)),
      swiggy(4, 30_000, '2026-11'),
      swiggy(4, 30_000, '2026-10'),
      tx({ date: '2026-12-02', amount: 50_000, merchantName: 'Local Mess', merchantId: 'lm' }),
    ];
    const f = detectFoodDelivery(input(txns), fmt)!;
    expect(f.title).toBe('6 food delivery orders this month');
    expect(f.amount).toBe(240_000);
    expect(f.detail).toContain('Swiggy orders came to ₹2400, about ₹400 each.');
    expect(f.detail).toContain('Your last 2 months averaged ₹300.');
    expect(f.detail).toContain('save about ₹800');
    expect(f.severity).toBe('warn');
    expect(f.categoryId).toBe('cat_food_self');
  });

  test('stays quiet under 5 orders or ₹1,000', () => {
    expect(detectFoodDelivery(input([1, 2, 3, 4].map((d) => swiggy(d))), fmt)).toBeNull();
    expect(detectFoodDelivery(input([1, 2, 3, 4, 5].map((d) => swiggy(d, 10_000))), fmt)).toBeNull();
  });

  test('without history it is information, not a warning', () => {
    const f = detectFoodDelivery(input([1, 2, 3, 4, 5].map((d) => swiggy(d))), fmt)!;
    expect(f.severity).toBe('info');
    expect(f.detail).not.toContain('averaged');
  });
});

describe('small spends', () => {
  test('many payments under ₹200 adding up', () => {
    const txns = Array.from({ length: 16 }, (_, i) =>
      tx({ date: day((i % 20) + 1), amount: 15_000, categoryId: 'cat_food_self' }),
    );
    const f = detectSmallSpends(input(txns), fmt)!;
    expect(f.title).toBe('16 small payments add up');
    expect(f.amount).toBe(240_000);
    expect(f.detail).toContain('about ₹120 a day');
    expect(f.categoryId).toBe('cat_food_self');
    expect(f.severity).toBe('info');
  });

  test('ignores ₹200 and over, and too few', () => {
    expect(detectSmallSpends(input(Array.from({ length: 20 }, () => tx({ amount: 20_000 }))), fmt)).toBeNull();
    expect(detectSmallSpends(input(Array.from({ length: 14 }, () => tx({ amount: 19_000 }))), fmt)).toBeNull();
  });
});

describe('weekends', () => {
  // December 2026: the 5th, 6th, 12th, 13th, 19th and 20th are weekend days.
  test('weekend days cost 1.5× weekdays or more', () => {
    const txns = [
      tx({ date: '2026-12-05', amount: 150_000 }),
      tx({ date: '2026-12-13', amount: 150_000 }),
      tx({ date: '2026-12-08', amount: 100_000 }),
      tx({ date: '2026-12-01', amount: 500_000, categoryId: 'cat_rent' }), // rent left out
    ];
    const f = detectWeekendSpike(input(txns), fmt)!;
    expect(f.title).toBe('Weekends cost more');
    expect(f.detail).toContain('About ₹500 a day on Saturdays and Sundays against ₹71 on weekdays');
    expect(f.detail).toContain('over 6 weekend days');
  });

  test('quiet when weekends are like weekdays', () => {
    const txns = [tx({ date: '2026-12-05', amount: 30_000 }), tx({ date: '2026-12-08', amount: 100_000 })];
    expect(detectWeekendSpike(input(txns), fmt)).toBeNull();
    expect(detectWeekendSpike(input(txns, { today: '2026-12-02' }), fmt)).toBeNull();
  });
});

describe('late night', () => {
  test('only entries with a time between 10 pm and 5 am', () => {
    const txns = [
      tx({ time: '23:10', amount: 30_000 }),
      tx({ time: '01:30', amount: 30_000 }),
      tx({ time: '22:00', amount: 30_000 }),
      tx({ time: '04:59', amount: 30_000 }),
      tx({ time: '21:59', amount: 90_000 }),
      tx({ time: null, amount: 90_000 }),
    ];
    const f = detectLateNight(input(txns), fmt)!;
    expect(f.amount).toBe(120_000);
    expect(f.detail).toContain('4 payments between 10 pm and 5 am');
    expect(detectLateNight(input(txns.slice(0, 3)), fmt)).toBeNull();
  });
});

describe('limits', () => {
  test('over the limit is an alert, in any month', () => {
    const f = detectLimits(input([tx({ categoryId: 'cat_travel', amount: 350_000 })], { today: '2027-01-05' }), fmt);
    expect(f).toHaveLength(1);
    expect(f[0]!.severity).toBe('alert');
    expect(f[0]!.amount).toBe(50_000);
    expect(f[0]!.title).toBe('Travel is over its limit');
  });

  test('ahead of the pro-rata share for the day is a warning, this month only', () => {
    // Day 10 of 31: share of ₹3,000 is ₹968; ₹2,000 spent is well ahead.
    const txns = [tx({ categoryId: 'cat_travel', amount: 200_000 })];
    const f = detectLimits(input(txns, { today: '2026-12-10' }), fmt)!;
    expect(f[0]!.severity).toBe('warn');
    expect(f[0]!.detail).toContain('Day 10 of 31');
    expect(f[0]!.detail).toContain('67% of the ₹3000 limit');
    expect(f[0]!.detail).toContain('₹45 a day');
    expect(detectLimits(input(txns, { today: '2026-12-02' }), fmt)).toEqual([]);
    expect(detectLimits(input(txns, { today: '2027-01-02' }), fmt)).toEqual([]);
    expect(
      detectLimits(input([tx({ categoryId: 'cat_travel', amount: 100_000 })], { today: '2026-12-10' }), fmt),
    ).toEqual([]);
  });

  test('refunds come off before checking', () => {
    const txns = [
      tx({ categoryId: 'cat_travel', amount: 350_000 }),
      tx({ categoryId: 'cat_travel', amount: 100_000, direction: 'credit', kind: 'refund', spend: false }),
    ];
    expect(detectLimits(input(txns, { today: '2026-12-31' }), fmt)).toEqual([]);
  });
});

describe('subscriptions', () => {
  const netflix = (month: string, amount = 64_900) =>
    tx({ date: `${month}-03`, amount, merchantId: 'nf', merchantName: 'Test Stream', categoryId: 'cat_entertainment' });

  test('tracked subscriptions with their yearly cost', () => {
    const f = detectSubscriptions(
      input([], {
        subscriptions: [
          { name: 'AI Pro', amount: 200_000 },
          { name: 'X', amount: null },
        ],
      }),
      fmt,
    );
    expect(f[0]!.id).toBe('subs_tracked');
    expect(f[0]!.title).toBe('1 subscription you track');
    expect(f[0]!.detail).toContain('₹2000 a month, ₹24000 a year');
  });

  test('same payee, same amount three months running', () => {
    const f = detectSubscriptions(input([netflix('2026-12'), netflix('2026-11', 64_500), netflix('2026-10')]), fmt);
    expect(f).toHaveLength(1);
    expect(f[0]!.title).toBe('Test Stream charges you every month');
    expect(f[0]!.detail).toContain('₹649 three months running, ₹7788 a year');
  });

  test('not when a month is missing, the amount moves, or it is already tracked', () => {
    expect(detectSubscriptions(input([netflix('2026-12'), netflix('2026-10')]), fmt)).toEqual([]);
    expect(
      detectSubscriptions(input([netflix('2026-12'), netflix('2026-11', 80_000), netflix('2026-10')]), fmt),
    ).toEqual([]);
    const tracked = detectSubscriptions(
      input([netflix('2026-12'), netflix('2026-11'), netflix('2026-10')], {
        subscriptions: [{ name: 'test stream', amount: 64_900 }],
      }),
      fmt,
    );
    expect(tracked.map((x) => x.id)).toEqual(['subs_tracked']);
  });
});

describe('spent more than came in', () => {
  test('spending and EMIs above income', () => {
    const txns = [
      tx({ direction: 'credit', kind: 'income', amount: 1_000_000, spend: false }),
      tx({ amount: 900_000 }),
      tx({ amount: 300_000, kind: 'emi', spend: false }),
    ];
    const f = detectOverIncome(input(txns), fmt)!;
    expect(f.amount).toBe(200_000);
    expect(f.severity).toBe('alert');
    expect(f.detail).toContain('₹12000 went out (spending ₹9000 and EMIs ₹3000) against ₹10000 received');
    expect(detectOverIncome(input(txns, { today: '2027-02-01' }), fmt)!.detail).toContain('came from savings');
  });

  test('says nothing when no income was recorded', () => {
    expect(detectOverIncome(input([tx({ amount: 900_000 })]), fmt)).toBeNull();
  });
});

describe('lent, not back yet', () => {
  const lent = [
    { person: 'Test Friend', remaining: 500_000, date: '2026-10-01', dueDate: '2026-11-30' },
    { person: 'Test Cousin', remaining: 100_000, date: '2026-12-01', dueDate: null },
    { person: 'Done', remaining: 0, date: '2026-01-01', dueDate: null },
  ];
  test('total, people, oldest and overdue, this month only', () => {
    const f = detectLentNotBack(input([], { lent }), fmt)!;
    expect(f.amount).toBe(600_000);
    expect(f.detail).toBe(
      '₹6000 with Test Friend, Test Cousin. The oldest is 80 days old, 1 past the date you agreed. A friendly reminder now is easier than later.',
    );
    expect(f.severity).toBe('warn');
    expect(f.action).toBe('people');
    expect(detectLentNotBack(input([], { lent, month: '2026-11' }), fmt)).toBeNull();
    expect(detectLentNotBack(input([]), fmt)).toBeNull();
  });
});

describe('category jump', () => {
  test('on pace for 1.5× usual and ₹1,000 more', () => {
    const txns = [
      tx({ date: '2026-11-10', amount: 200_000 }),
      tx({ date: '2026-10-10', amount: 200_000 }),
      tx({ date: '2026-09-10', amount: 200_000 }),
      tx({ date: '2026-12-10', amount: 300_000 }),
    ];
    const f = detectCategorySpikes(input(txns), fmt);
    expect(f).toHaveLength(1);
    expect(f[0]!.title).toBe('More than usual on Shopping');
    // ₹3,000 by day 20 of 31 is on pace for ₹4,650.
    expect(f[0]!.detail).toContain('on pace for ₹4650');
    expect(f[0]!.amount).toBe(265_000);
    expect(detectCategorySpikes(input(txns), fmt, new Set(['cat_shopping']))).toEqual([]);
  });

  test('a past month uses its full total, and no history means no jump', () => {
    const past = [tx({ date: '2026-10-10', amount: 100_000 }), tx({ date: '2026-11-10', amount: 300_000 })];
    const f = detectCategorySpikes(input(past, { month: '2026-11' }), fmt);
    expect(f[0]!.amount).toBe(200_000);
    expect(f[0]!.detail).not.toContain('on pace');
    expect(detectCategorySpikes(input([tx({ amount: 900_000 })]), fmt)).toEqual([]);
  });
});

describe('front-loaded month', () => {
  test('most of the month went in days 1 to 10', () => {
    const txns = [
      tx({ date: '2026-11-02', amount: 600_000 }),
      tx({ date: '2026-11-25', amount: 200_000 }),
      tx({ date: '2026-11-01', amount: 2_000_000, categoryId: 'cat_rent' }),
      tx({ date: '2026-11-03', amount: 900_000, linked: true }),
    ];
    const f = detectFrontLoaded(input(txns, { month: '2026-11' }), fmt)!;
    expect(f.detail).toContain(
      '75% of everyday spending (₹6000 of ₹8000) went out in days 1 to 10, a third of the month',
    );
  });

  test('not before day 11, not for an even month', () => {
    const txns = [tx({ date: '2026-12-02', amount: 600_000 })];
    expect(detectFrontLoaded(input(txns, { today: '2026-12-10' }), fmt)).toBeNull();
    const even = [
      tx({ date: '2026-11-05', amount: 300_000 }),
      tx({ date: '2026-11-15', amount: 300_000 }),
      tx({ date: '2026-11-25', amount: 300_000 }),
    ];
    expect(detectFrontLoaded(input(even, { month: '2026-11' }), fmt)).toBeNull();
  });
});

describe('detectAll', () => {
  test('alerts first, then warnings, then information; limits suppress a jump on the same category', () => {
    const txns = [
      tx({ direction: 'credit', kind: 'income', amount: 100_000, spend: false }),
      tx({ categoryId: 'cat_travel', amount: 350_000 }),
      tx({ categoryId: 'cat_travel', date: '2026-11-04', amount: 100_000 }),
      ...[1, 2, 3, 4, 5].map((d) => swiggy(d)),
    ];
    const all = detectAll(input(txns), fmt);
    expect(all.map((f) => f.severity)).toEqual(
      [...all.map((f) => f.severity)].sort(
        (a, b) => ['alert', 'warn', 'info'].indexOf(a) - ['alert', 'warn', 'info'].indexOf(b),
      ),
    );
    expect(all[0]!.severity).toBe('alert');
    expect(all.some((f) => f.id === 'spike_cat_travel')).toBe(false);
    expect(all.some((f) => f.id === 'limit_cat_travel')).toBe(true);
    expect(all.some((f) => f.id === 'food_delivery')).toBe(true);
    for (const f of all) expect(f.title).not.toMatch(/₹/);
  });
});

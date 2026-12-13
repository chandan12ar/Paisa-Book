import {
  budgetPace,
  calendarWeeks,
  categoryChanges,
  defaultGroups,
  heatLevels,
  monthInsightCards,
  type DashTxn,
} from '../../src/core/dashboard';

const tx = (id: string, date: string, amount: number, extra: Partial<DashTxn> = {}): DashTxn => ({
  id,
  date,
  amount,
  categoryId: 'cat-a',
  label: null,
  spend: true,
  ...extra,
});

describe('budgetPace', () => {
  it('works out per day, projection and the even-spend marker', () => {
    const p = budgetPace({ spent: 10_000_00, budget: 30_000_00, daysElapsed: 10, daysInMonth: 31 });
    expect(p.perDay).toBe(1_000_00);
    expect(p.projected).toBe(31_000_00);
    expect(p.usedShare).toBeCloseTo(1 / 3);
    expect(p.evenShare).toBeCloseTo(10 / 31);
    expect(p.perDayLeft).toBe(952_00); // ₹20,000 over 21 days, whole rupees
    expect(p.status).toBe('on_track');
  });

  it('flags spending ahead of an even pace and over budget', () => {
    expect(budgetPace({ spent: 20_000_00, budget: 30_000_00, daysElapsed: 10, daysInMonth: 30 }).status).toBe('ahead');
    expect(budgetPace({ spent: 31_000_00, budget: 30_000_00, daysElapsed: 20, daysInMonth: 30 }).status).toBe('over');
  });

  it('has no budget figures without a budget, and no per-day left once the month is over', () => {
    const none = budgetPace({ spent: 500_00, budget: null, daysElapsed: 5, daysInMonth: 30 });
    expect(none.usedShare).toBeNull();
    expect(none.status).toBeNull();
    expect(budgetPace({ spent: 1, budget: 10, daysElapsed: 30, daysInMonth: 30 }).perDayLeft).toBeNull();
    expect(budgetPace({ spent: 0, budget: 10, daysElapsed: 0, daysInMonth: 30 }).perDay).toBe(0);
  });
});

describe('heatLevels', () => {
  it('shades by quarter of the busiest day and leaves empty days at 0', () => {
    expect(heatLevels([0, 100, 250, 500, 760, 1000])).toEqual([0, 1, 1, 2, 4, 4]);
    expect(heatLevels([0, 0])).toEqual([0, 0]);
  });
});

describe('calendarWeeks', () => {
  it('starts on Monday and pads the edges', () => {
    // 1 Dec 2026 is a Tuesday.
    const w = calendarWeeks('2026-12');
    expect(w[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
    expect(w.at(-1)).toEqual([28, 29, 30, 31, null, null, null]);
    expect(w.flat().filter((d) => d != null)).toHaveLength(31);
  });
});

describe('categoryChanges', () => {
  it('pairs each category with last month and computes the change', () => {
    const rows = categoryChanges(
      [
        { categoryId: 'a', amount: 150 },
        { categoryId: 'b', amount: 300 },
        { categoryId: 'c', amount: 0 },
      ],
      [{ categoryId: 'a', amount: 100 }],
    );
    expect(rows).toEqual([
      { categoryId: 'b', now: 300, prev: 0, pct: null },
      { categoryId: 'a', now: 150, prev: 100, pct: 50 },
    ]);
  });
});

describe('defaultGroups', () => {
  it('groups food and subscription categories by name', () => {
    const g = defaultGroups([
      { id: '1', name: 'Food at home' },
      { id: '2', name: 'Food out' },
      { id: '3', name: 'AI & tech subscriptions' },
      { id: '4', name: 'Rent' },
    ]);
    expect(g.map((x) => [x.key, [...x.categoryIds]])).toEqual([
      ['food', ['1', '2']],
      ['subs', ['3']],
    ]);
  });
});

describe('monthInsightCards', () => {
  const txns: DashTxn[] = [
    tx('t1', '2026-12-01', 200_00, { label: 'Tea stall', categoryId: 'food' }),
    tx('t2', '2026-12-01', 50_00, { label: 'Tea stall', categoryId: 'food' }),
    tx('t3', '2026-12-04', 1_500_00, { label: 'Test Store', categoryId: 'shop' }),
    tx('t4', '2026-12-08', 300_00, { label: 'Tea stall', categoryId: 'food' }),
    tx('t5', '2026-12-09', 999_00, { spend: false }),
    tx('t6', '2026-11-30', 400_00, { categoryId: 'food' }),
  ];
  const groups = [{ key: 'food', title: 'All food', categoryIds: new Set(['food']) }];
  const cards = monthInsightCards({ txns, month: '2026-12', today: '2026-12-10', groups });
  const byKind = Object.fromEntries(cards.map((c) => [c.kind, c]));

  it('finds the biggest expense and the most expensive day', () => {
    expect(byKind.biggest).toMatchObject({ amount: 1_500_00, label: 'Test Store', date: '2026-12-04' });
    expect(byKind.top_day).toMatchObject({ date: '2026-12-04', amount: 1_500_00, count: 1 });
  });

  it('totals a category group with its share', () => {
    expect(byKind.group).toMatchObject({ key: 'food', amount: 550_00, count: 3 });
    expect((byKind.group as { share: number }).share).toBeCloseTo(550 / 2050);
  });

  it('compares this week with last week across the month edge', () => {
    // Week of Mon 7 Dec: 300 on the 8th. Week of Mon 30 Nov: 400 + 200 + 50 + 1500.
    expect(byKind.week).toMatchObject({ thisWeek: 300_00, lastWeek: 2_150_00, pct: -86 });
  });

  it('counts no-spend days and the current run', () => {
    // Days 1..10 with spending on 1, 4, 8 → 7 quiet days; 9 and 10 are quiet in a row.
    expect(byKind.no_spend).toMatchObject({ days: 7, streak: 2 });
  });

  it('names the most repeated payee', () => {
    expect(byKind.repeated).toMatchObject({ label: 'Tea stall', count: 3, amount: 550_00 });
  });

  it('says nothing for a month without spending', () => {
    expect(monthInsightCards({ txns, month: '2026-10', today: '2026-12-10' })).toEqual([]);
  });
});

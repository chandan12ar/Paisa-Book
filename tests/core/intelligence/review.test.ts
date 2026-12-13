import {
  averageOfActive,
  compareMonths,
  elapsedDays,
  investedThisMonth,
  isSavingsCategory,
  leftThisMonth,
  monthFlow,
  payeeStats,
  peopleLedger,
  type ReviewTxn,
} from '../../../src/core/intelligence/review';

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

const salary = (date: string, amount: number) =>
  tx({ date, amount, direction: 'credit', kind: 'income', spend: false, categoryId: 'cat_income' });

describe('monthFlow', () => {
  test('income, spending less refunds, EMIs kept apart, other months ignored', () => {
    const f = monthFlow(
      [
        salary('2026-12-01', 5_000_000),
        tx({ amount: 300_000 }),
        tx({ amount: 50_000, direction: 'credit', kind: 'refund', spend: false }),
        tx({ amount: 800_000, kind: 'emi', spend: false }),
        tx({ amount: 999_999, kind: 'transfer', spend: false }),
        tx({ date: '2026-11-30', amount: 777_777 }),
      ],
      '2026-12',
    );
    expect(f).toEqual({ month: '2026-12', income: 5_000_000, spent: 250_000, emiPaid: 800_000, kept: 3_950_000 });
  });

  test('refunds never push spending below zero', () => {
    const f = monthFlow([tx({ amount: 50_000, direction: 'credit', kind: 'refund', spend: false })], '2026-12');
    expect(f.spent).toBe(0);
  });
});

describe('leftThisMonth', () => {
  const flow = { month: '2026-12', income: 5_000_000, spent: 1_000_000, emiPaid: 800_000, kept: 3_200_000 };
  const dues = [
    { type: 'emi' as const, dueDate: '2026-12-20', amount: 500_000, paid: false },
    { type: 'bill' as const, dueDate: '2026-12-25', amount: 200_000, paid: false },
    { type: 'emi' as const, dueDate: '2026-12-05', amount: 800_000, paid: true },
    { type: 'credit_card' as const, dueDate: '2026-12-15', amount: 900_000, paid: false },
    { type: 'subscription' as const, dueDate: '2026-12-28', amount: null, paid: false },
    { type: 'bill' as const, dueDate: '2027-01-02', amount: 100_000, paid: false },
  ];

  test('this month takes off EMIs paid and everything still due (not card bills)', () => {
    const l = leftThisMonth(flow, dues, true);
    expect(l.label).toBe('Left this month');
    expect(l.stillDue).toBe(700_000);
    expect(l.commitments).toBe(1_500_000);
    expect(l.amount).toBe(5_000_000 - 1_000_000 - 1_500_000);
    expect(l.unknownDue).toBe(1);
  });

  test('a past month is what was kept', () => {
    const l = leftThisMonth(flow, dues, false);
    expect(l.label).toBe('Kept');
    expect(l.stillDue).toBe(0);
    expect(l.amount).toBe(3_200_000);
  });
});

describe('investedThisMonth', () => {
  test('savings category, SIPs and goal payments, each debit once', () => {
    const sip = tx({ amount: 500_000, categoryId: 'cat_other', linked: true });
    const sipInCat = tx({ amount: 300_000, categoryId: 'cat_savings', linked: true });
    const inv = investedThisMonth(
      {
        month: '2026-12',
        txns: [
          tx({ amount: 200_000, categoryId: 'cat_savings' }),
          tx({ amount: 20_000, categoryId: 'cat_savings', direction: 'credit', kind: 'refund', spend: false }),
          sip,
          sipInCat,
          tx({ amount: 100_000, categoryId: 'cat_savings', date: '2026-11-03' }),
          tx({ amount: 100_000, categoryId: 'cat_savings', kind: 'transfer', spend: false }),
        ],
        savingsCategoryIds: new Set(['cat_savings']),
        sipTxnIds: new Set([sip.id, sipInCat.id]),
        goalPayments: [
          { date: '2026-12-02', amount: 400_000 },
          { date: '2026-12-09', amount: -100_000 },
          { date: '2026-11-02', amount: 900_000 },
        ],
      },
      5_000_000,
    );
    expect(inv).toEqual({ category: 480_000, sips: 500_000, goals: 300_000, total: 1_280_000, pctOfIncome: 26 });
  });

  test('no income gives no share', () => {
    const inv = investedThisMonth(
      { month: '2026-12', txns: [], savingsCategoryIds: new Set(), sipTxnIds: new Set(), goalPayments: [] },
      0,
    );
    expect(inv.total).toBe(0);
    expect(inv.pctOfIncome).toBeNull();
  });

  test('knows savings categories by id or name', () => {
    expect(isSavingsCategory({ id: 'cat_savings', name: 'x' })).toBe(true);
    expect(isSavingsCategory({ id: 'c1', name: 'Mutual funds' })).toBe(true);
    expect(isSavingsCategory({ id: 'c2', name: 'Monthly SIP' })).toBe(true);
    expect(isSavingsCategory({ id: 'c3', name: 'Shopping' })).toBe(false);
  });
});

describe('compareMonths', () => {
  test('changes and whether each is good news', () => {
    const rows = compareMonths(
      { month: '2026-12', income: 5_000_000, spent: 1_200_000, emiPaid: 0, kept: 3_800_000 },
      { month: '2026-11', income: 5_000_000, spent: 1_000_000, emiPaid: 0, kept: 4_000_000 },
    );
    expect(rows.map((r) => [r.key, r.delta, r.pct, r.better])).toEqual([
      ['spent', 200_000, 20, false],
      ['received', 0, 0, null],
      ['kept', -200_000, -5, false],
    ]);
  });

  test('no percent against an empty month', () => {
    const rows = compareMonths(
      { month: '2026-12', income: 100, spent: 100, emiPaid: 0, kept: 0 },
      { month: '2026-11', income: 0, spent: 0, emiPaid: 0, kept: 0 },
    );
    expect(rows[0]!.pct).toBeNull();
    expect(rows[0]!.better).toBe(false);
    expect(rows[1]!.better).toBe(true);
  });
});

describe('elapsedDays', () => {
  test('past, current and future months', () => {
    expect(elapsedDays('2026-11', '2026-12-13')).toBe(30);
    expect(elapsedDays('2026-12', '2026-12-13')).toBe(13);
    expect(elapsedDays('2027-01', '2026-12-13')).toBe(0);
  });
});

describe('peopleLedger', () => {
  test('merges this month with open lends by name, net per person', () => {
    const rows = peopleLedger(
      [
        { key: 'p1', name: 'Test Friend', paid: 200_000, received: 50_000 },
        { key: 'p2', name: 'Test Cousin', paid: 10_000, received: 0 },
      ],
      [
        { person: 'test friend', direction: 'out', remaining: 300_000 },
        { person: 'Test Lender', direction: 'in', remaining: 1_000_000 },
        { person: 'Settled', direction: 'out', remaining: 0 },
      ],
    );
    expect(rows.map((r) => [r.name, r.net, r.owesYou, r.youOwe])).toEqual([
      ['Test Lender', 0, 0, 1_000_000],
      ['Test Friend', -150_000, 300_000, 0],
      ['Test Cousin', -10_000, 0, 0],
    ]);
  });
});

describe('payeeStats', () => {
  test('average per visit and the payee paid most often', () => {
    const { rows, mostOften } = payeeStats([
      { key: 'a', name: 'Big Store', amount: 900_000, count: 2 },
      { key: 'b', name: 'Chai Point', amount: 60_000, count: 12 },
    ]);
    expect(rows[1]!.average).toBe(5_000);
    expect(mostOften?.name).toBe('Chai Point');
  });

  test('no "most often" for one-off visits', () => {
    expect(payeeStats([{ key: 'a', name: 'Once', amount: 100, count: 1 }]).mostOften).toBeNull();
    expect(payeeStats([]).mostOften).toBeNull();
  });
});

test('averageOfActive skips empty months', () => {
  expect(averageOfActive([0, 100, 300, 0])).toBe(200);
  expect(averageOfActive([0, 0])).toBe(0);
});

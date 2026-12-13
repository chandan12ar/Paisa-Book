import { incomeThisMonth, moneyOverview, type LendInput } from '../../src/core/money-overview';

const TODAY = '2026-12-13';
const lend = (over: Partial<LendInput>): LendInput => ({
  id: 'l1',
  person: 'Test Person A',
  direction: 'out',
  amount: 100000,
  repaid: 0,
  dueDate: null,
  settledAt: null,
  ...over,
});

describe('moneyOverview', () => {
  test('empty list gives zeros', () => {
    expect(moneyOverview([], TODAY)).toEqual({
      youGet: 0,
      youOwe: 0,
      overdue: 0,
      overdueCount: 0,
      youOweOverdue: 0,
      people: [],
      settledCount: 0,
    });
  });

  test('sums what others owe and what you owe from the outstanding amount', () => {
    const o = moneyOverview(
      [
        lend({ id: 'a', repaid: 30000 }),
        lend({ id: 'b', person: 'Test Person B', direction: 'in', amount: 50000, repaid: 10000 }),
      ],
      TODAY,
    );
    expect(o.youGet).toBe(70000);
    expect(o.youOwe).toBe(40000);
    expect(o.overdue).toBe(0);
  });

  test('overdue is only the outstanding of lent entries whose due date has passed', () => {
    const o = moneyOverview(
      [
        lend({ id: 'past', dueDate: '2026-12-01', repaid: 25000 }), // 75000 overdue
        lend({ id: 'today', dueDate: TODAY }), // due today: not overdue yet
        lend({ id: 'future', dueDate: '2026-12-31' }),
        lend({ id: 'nodate', dueDate: null }), // no due date: never overdue
        lend({ id: 'borrowed', direction: 'in', dueDate: '2026-11-01', amount: 20000 }),
      ],
      TODAY,
    );
    expect(o.overdue).toBe(75000);
    expect(o.overdueCount).toBe(1);
    expect(o.youOweOverdue).toBe(20000);
    expect(o.youGet).toBe(75000 + 100000 * 3);
    const flags = Object.fromEntries(o.people.map((p) => [p.id, p.overdue]));
    expect(flags).toEqual({ past: true, today: false, future: false, nodate: false, borrowed: true });
  });

  test('settled and fully repaid entries are left out and counted', () => {
    const o = moneyOverview(
      [
        lend({ id: 'paid', dueDate: '2026-11-01', repaid: 100000 }),
        lend({ id: 'closed', dueDate: '2026-11-01', settledAt: '2026-12-02', repaid: 10000 }),
        lend({ id: 'open', amount: 5000 }),
      ],
      TODAY,
    );
    expect(o.settledCount).toBe(2);
    expect(o.overdue).toBe(0);
    expect(o.youGet).toBe(5000);
    expect(o.people.map((p) => p.id)).toEqual(['open']);
  });

  test('rows carry lent, returned, outstanding and progress', () => {
    const [p] = moneyOverview([lend({ amount: 80000, repaid: 20000 })], TODAY).people;
    expect(p).toMatchObject({ lent: 80000, returned: 20000, outstanding: 60000, progress: 0.25 });
  });

  test('rows sort overdue first, then by due date, then by amount left', () => {
    const o = moneyOverview(
      [
        lend({ id: 'big-nodate', amount: 900000 }),
        lend({ id: 'small-nodate', amount: 1000 }),
        lend({ id: 'soon', dueDate: '2026-12-20' }),
        lend({ id: 'later', dueDate: '2027-01-10' }),
        lend({ id: 'late', dueDate: '2026-12-10' }),
      ],
      TODAY,
    );
    expect(o.people.map((p) => p.id)).toEqual(['late', 'soon', 'later', 'big-nodate', 'small-nodate']);
  });
});

describe('incomeThisMonth', () => {
  const txn = (over: Record<string, unknown>) => ({
    id: 't',
    date: '2026-12-01',
    amount: 5000000,
    direction: 'credit' as const,
    kind: 'income',
    deletedAt: null,
    merchantName: 'Salary',
    merchantRaw: null,
    note: null,
    ...over,
  });

  test('counts only income credits in the current month', () => {
    const r = incomeThisMonth(
      [
        txn({ id: 'sal', date: '2026-12-01' }),
        txn({ id: 'side', date: '2026-12-10', amount: 150000, merchantName: null, merchantRaw: 'Test Payer' }),
        txn({ id: 'refund', kind: 'refund' }),
        txn({ id: 'spend', direction: 'debit', kind: 'expense' }),
        txn({ id: 'lastmonth', date: '2026-11-30' }),
        txn({ id: 'deleted', deletedAt: '2026-12-05T00:00:00Z' }),
      ],
      TODAY,
    );
    expect(r.total).toBe(5150000);
    expect(r.entries).toEqual([
      { id: 'side', date: '2026-12-10', name: 'Test Payer', amount: 150000 },
      { id: 'sal', date: '2026-12-01', name: 'Salary', amount: 5000000 },
    ]);
  });

  test('falls back to a plain name', () => {
    const r = incomeThisMonth([txn({ merchantName: null, merchantRaw: ' ', note: null })], TODAY);
    expect(r.entries[0]!.name).toBe('Income');
  });
});

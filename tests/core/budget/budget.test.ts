import { addMonths } from '../../../src/core/emi/schedule';
import { baseBudget, wallet, type BudgetEntry } from '../../../src/core/budget/wallet';
import { endOfMonth, safeToSpend, type StsAccount } from '../../../src/core/budget/safe-to-spend';

describe('budget wallet', () => {
  const budgets: BudgetEntry[] = [
    { month: 'default', amount: 2000000, rollover: true }, // ₹20,000
    { month: '2026-12', amount: 2500000, rollover: true },
  ];

  it('uses the month amount, else the default', () => {
    expect(baseBudget(budgets, '2026-12')).toBe(2500000);
    expect(baseBudget(budgets, '2026-11')).toBe(2000000);
    expect(baseBudget([], '2026-11')).toBeNull();
  });

  it('carries only surplus, never debt', () => {
    const spent = new Map([
      ['2026-10', 1500000],
      ['2026-11', 2600000],
      ['2026-12', 1000000],
    ]);
    // Oct: 20k − 15k = 5k carry. Nov: 20k + 5k − 26k = −1k → 0. Dec: 25k + 0.
    const w = wallet(budgets, spent, '2026-12');
    expect(w.carried).toBe(0);
    expect(w.total).toBe(2500000);
    expect(w.left).toBe(1500000);
    const w2 = wallet(
      budgets,
      new Map([
        ['2026-10', 1500000],
        ['2026-11', 1000000],
      ]),
      '2026-12',
    );
    expect(w2.carried).toBe(1500000); // Oct carry 5k; Nov 20k + 5k − 10k = 15k
  });

  it('rollover off means no carry', () => {
    const w = wallet([{ month: 'default', amount: 1000000, rollover: false }], new Map([['2026-11', 0]]), '2026-12');
    expect(w.carried).toBe(0);
    expect(w.left).toBe(1000000);
  });

  it('caps the chain at 24 months', () => {
    const spent = new Map<string, number>();
    for (let i = 1; i <= 40; i++) spent.set(addMonths('2026-12', -i), 0);
    const w = wallet([{ month: 'default', amount: 100, rollover: true }], spent, '2026-12');
    expect(w.carried).toBe(24 * 100);
  });
});

describe('safe to spend', () => {
  const acc = (over: Partial<StsAccount> = {}): StsAccount => ({
    type: 'savings',
    isOwn: true,
    archived: false,
    lastBalance: 3000000,
    lastBalanceAt: '2026-12-10T05:00:00Z',
    ...over,
  });

  it('divides what is left by days to salary', () => {
    const r = safeToSpend({
      today: '2026-12-13',
      accounts: [acc(), acc({ type: 'credit_card', lastBalance: 999999 }), acc({ lastBalance: null })],
      dues: [
        { dueDate: '2026-12-15', amount: 149900, open: true },
        { dueDate: '2026-12-20', amount: 500000, open: false },
        { dueDate: '2027-01-05', amount: 100000, open: true },
        { dueDate: '2026-12-28', amount: null, open: true },
      ],
      nextSalary: '2027-01-01',
      savingsGoalLeft: 500000,
    });
    if (r.status !== 'ok') throw new Error('expected ok');
    expect(r.balances).toBe(3000000);
    expect(r.dues).toBe(149900);
    expect(r.unknownDues).toBe(1);
    expect(r.days).toBe(19);
    expect(r.perDay).toBe(Math.floor((3000000 - 149900 - 500000) / 19));
  });

  it('never goes below zero and handles no balances', () => {
    const r = safeToSpend({
      today: '2026-12-13',
      accounts: [acc({ lastBalance: 1000 })],
      dues: [{ dueDate: '2026-12-14', amount: 50000, open: true }],
      nextSalary: null,
      savingsGoalLeft: 0,
    });
    expect(r.status === 'ok' && r.perDay).toBe(0);
    expect(
      safeToSpend({ today: '2026-12-13', accounts: [], dues: [], nextSalary: null, savingsGoalLeft: 0 }).status,
    ).toBe('no_balance');
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28');
  });
});

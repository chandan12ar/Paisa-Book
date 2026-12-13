import { addIncomeSource, addLend, addLendPayment } from '../../../src/data/repos/money';
import { createObligation } from '../../../src/data/repos/obligations';
import { insertTxn } from '../../../src/data/repos/transactions';
import { refreshSchedules } from '../../../src/data/services/emi';
import {
  getPlanMoney,
  getRepayStrategy,
  loadPlan,
  setPlanMoney,
  setRepayStrategy,
} from '../../../src/data/services/intelligence';
import { makeTestCtx } from './testdb';

const R = (r: number) => r * 100;

describe('intelligence plan from the ledger', () => {
  it('reads income, EMIs, subscriptions, borrowed money and settings', async () => {
    const ctx = await makeTestCtx();
    await addIncomeSource(ctx, { name: 'Salary', expectedDay: 1, amount: R(60000) });
    const base = {
      lender: null,
      debitAccountId: null,
      mandate: 'nach' as const,
      startDate: '2026-12-01',
      endDate: null,
      totalInstalments: null,
      principal: null,
      ratePct: null,
      matchKeywords: [],
      remindDays: [1],
      graceDays: 2,
    };
    await createObligation(ctx, { ...base, type: 'emi', name: 'Bike loan', amount: R(5000), dueDay: 5 });
    await createObligation(ctx, { ...base, type: 'subscription', name: 'Claude Pro', amount: R(2000), dueDay: 15 });
    await refreshSchedules(ctx, '2026-12-13');
    for (const m of ['2026-10', '2026-11'])
      await insertTxn(ctx, {
        date: `${m}-08`,
        amount: R(18000),
        direction: 'debit',
        kind: 'expense',
        source: 'manual',
        categoryId: 'cat_essentials',
      });
    const lend = await addLend(ctx, { person: 'Ravi', direction: 'in', amount: R(40000), date: '2026-10-01' });
    await addLendPayment(ctx, lend, R(5000), '2026-11-30');
    await addLend(ctx, {
      person: 'Arun',
      direction: 'out',
      amount: R(3000),
      date: '2026-11-01',
      dueDate: '2026-11-20',
    });

    let p = await loadPlan(ctx, '2026-12-13');
    expect(p.money).toEqual({ amount: R(60000), source: 'income' });
    expect(p.commitments).toMatchObject({ emis: R(5000), subscriptions: R(2000) });
    expect(p.everyday).toMatchObject({ usual: R(18000), monthsUsed: 2 });
    expect(p.repay.owedTotal).toBe(R(35000));
    expect(p.lent.overdue.map((d) => d.person)).toEqual(['Arun']);
    // 60,000 − 7,000 − 18,000 − 3,000 cushion = 32,000 free; all 35,000 owed can't go this month.
    expect(p.free).toBe(R(32000));
    expect(p.repay.thisMonth).toBe(R(32000));
    expect(p.repay.monthsToClear).toBe(2);

    await setPlanMoney(ctx, R(35000));
    await setRepayStrategy(ctx, 'smallest');
    expect(await getPlanMoney(ctx)).toBe(R(35000));
    expect(await getRepayStrategy(ctx)).toBe('smallest');
    p = await loadPlan(ctx, '2026-12-13');
    expect(p.money.source).toBe('set');
    expect(p.free).toBe(R(35000 - 7000 - 18000 - 1700));
    await setPlanMoney(ctx, null);
    expect(await getPlanMoney(ctx)).toBeNull();
  });
});

describe('intelligence plan: who it was for', () => {
  it('passes each entry’s "for whom" to the plan', async () => {
    const ctx = await makeTestCtx();
    await insertTxn(ctx, {
      date: '2026-12-08',
      amount: R(1500),
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_friends',
      forWhom: 'friends',
    });
    await insertTxn(ctx, {
      date: '2026-12-09',
      amount: R(500),
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_self',
    });
    const p = await loadPlan(ctx, '2026-12-13');
    expect(p.forWhom.byWho).toEqual([
      { who: 'friends', amount: R(1500), count: 1 },
      { who: 'untagged', amount: R(500), count: 1 },
    ]);
    expect(p.forWhom.notable[0]).toMatchObject({ category: 'Food', who: 'friends', pct: 75 });
  });
});

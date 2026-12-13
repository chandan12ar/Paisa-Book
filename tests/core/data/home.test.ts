import { createAccount, setBalance } from '../../../src/data/repos/accounts';
import { updateCategory } from '../../../src/data/repos/categories';
import { addIncomeSource, setBudget } from '../../../src/data/repos/money';
import { createObligation } from '../../../src/data/repos/obligations';
import { insertTxn } from '../../../src/data/repos/transactions';
import { refreshSchedules } from '../../../src/data/services/emi';
import { backupIsDue, homeMoney } from '../../../src/data/services/home';
import { makeTestCtx } from './testdb';

describe('home money', () => {
  it('puts safe to spend, wallet, limits and next 7 days together', async () => {
    const ctx = await makeTestCtx();
    const acc = await createAccount(ctx, { name: 'Salary', bank: 'unionbank', last4: '0004', type: 'savings' });
    await setBalance(ctx, acc, 3000000, '2026-12-12T04:00:00Z');
    await addIncomeSource(ctx, { name: 'Salary', expectedDay: 1, amount: null });
    await createObligation(ctx, {
      type: 'emi',
      name: 'Bike loan',
      lender: 'TEST Bank',
      amount: 300000,
      dueDay: 15,
      debitAccountId: acc,
      mandate: 'nach',
      startDate: '2026-12-01',
      endDate: null,
      totalInstalments: 12,
      principal: null,
      ratePct: null,
      matchKeywords: [],
      remindDays: [1],
      graceDays: 2,
    });
    await refreshSchedules(ctx, '2026-12-13');
    await setBudget(ctx, 'default', 2000000, false);
    await updateCategory(ctx.db, 'cat_food_self', { monthlyLimit: 10000 });
    await insertTxn(ctx, {
      date: '2026-12-05',
      amount: 12000,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_self',
    });

    const h = await homeMoney(ctx, '2026-12-13', new Date('2026-12-13T06:00:00Z'));
    expect(h.sts.status).toBe('ok');
    if (h.sts.status === 'ok') {
      expect(h.sts.dues).toBe(300000);
      expect(h.sts.until).toBe('2027-01-01');
      expect(h.sts.perDay).toBe(Math.floor((3000000 - 300000) / 19));
    }
    expect(h.wallet.spent).toBe(12000);
    expect(h.wallet.left).toBe(2000000 - 12000);
    expect(h.limits.map((l) => l.categoryId)).toEqual(['cat_food_self']);
    expect(h.next7.map((n) => n.name)).toEqual(['Bike loan']);
    expect(h.setup).toMatchObject({ balance: true, payday: true, entries: true, hidden: false });
  });

  it('asks for a backup weekly once there is data', () => {
    const now = new Date('2026-12-13T00:00:00Z');
    expect(backupIsDue(null, 5, now)).toBe(false);
    expect(backupIsDue(null, 25, now)).toBe(true);
    expect(backupIsDue('2026-12-10T00:00:00Z', 25, now)).toBe(false);
    expect(backupIsDue('2026-12-01T00:00:00Z', 25, now)).toBe(true);
  });
});

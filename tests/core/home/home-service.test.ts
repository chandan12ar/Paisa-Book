import { createAccount } from '../../../src/data/repos/accounts';
import { setBudget } from '../../../src/data/repos/money';
import { createObligation } from '../../../src/data/repos/obligations';
import { insertTxn } from '../../../src/data/repos/transactions';
import { refreshSchedules } from '../../../src/data/services/emi';
import { homeMoney, monthWallet } from '../../../src/data/services/home';
import { makeTestCtx } from '../data/testdb';

describe('home service, month-aware additions', () => {
  it('lists the rest of this month dues with the account they are paid from', async () => {
    const ctx = await makeTestCtx();
    const acc = await createAccount(ctx, { name: 'Salary', bank: 'unionbank', last4: '0007', type: 'savings' });
    await createObligation(ctx, {
      type: 'emi',
      name: 'Phone EMI',
      lender: 'TEST Bank',
      amount: 250000,
      dueDay: 28,
      debitAccountId: acc,
      mandate: 'nach',
      startDate: '2026-12-01',
      endDate: null,
      totalInstalments: 6,
      principal: null,
      ratePct: null,
      matchKeywords: [],
      remindDays: [1],
      graceDays: 2,
    });
    await refreshSchedules(ctx, '2026-12-13');

    const h = await homeMoney(ctx, '2026-12-13', new Date('2026-12-13T06:00:00Z'));
    expect(h.dueThisMonth).toEqual([
      expect.objectContaining({
        name: 'Phone EMI',
        dueDate: '2026-12-28',
        amount: 250000,
        type: 'emi',
        accountId: acc,
      }),
    ]);
    // Not within the next 7 days.
    expect(h.next7).toEqual([]);
  });

  it('gives the budget wallet for a past month, and none where no budget applies', async () => {
    const ctx = await makeTestCtx();
    await setBudget(ctx, '2026-11', 5000000, false);
    await insertTxn(ctx, {
      date: '2026-11-20',
      amount: 1200000,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_self',
    });
    await insertTxn(ctx, {
      date: '2026-12-02',
      amount: 99900,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_self',
    });
    const nov = await monthWallet(ctx, '2026-11');
    expect(nov).toMatchObject({ month: '2026-11', total: 5000000, spent: 1200000, left: 3800000 });
    const oct = await monthWallet(ctx, '2026-10');
    expect(oct.total).toBeNull();
  });
});

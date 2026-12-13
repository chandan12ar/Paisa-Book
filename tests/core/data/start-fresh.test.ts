import { createAccount, listAccounts } from '../../../src/data/repos/accounts';
import { listCategories } from '../../../src/data/repos/categories';
import { getSetting, setSetting } from '../../../src/data/repos/settings';
import { insertTxn, listTxns } from '../../../src/data/repos/transactions';
import { clearEntries } from '../../../src/data/services/wipe';
import { makeTestCtx } from './testdb';

const base = {
  date: '2026-12-03',
  amount: 1000,
  direction: 'debit' as const,
  kind: 'expense' as const,
  source: 'manual' as const,
  note: 'TEST entry',
};

describe('Start fresh (clear entries, keep setup)', () => {
  it('removes every entry and keeps accounts, categories and settings', async () => {
    const ctx = await makeTestCtx();
    await createAccount(ctx, { name: 'TEST Savings', bank: 'TEST', last4: '0042', type: 'savings' });
    await setSetting(ctx.db, 'payday', '1');
    await insertTxn(ctx, base);
    await insertTxn(ctx, { ...base, date: '2026-12-10' });
    const catsBefore = (await listCategories(ctx.db, { includeHidden: true })).length;

    const res = await clearEntries(ctx);

    expect(res.entries).toBe(2);
    expect(await listTxns(ctx)).toEqual([]);
    expect((await listAccounts(ctx)).some((a) => a.label.includes('TEST Savings'))).toBe(true);
    expect((await listCategories(ctx.db, { includeHidden: true })).length).toBe(catsBefore);
    expect(await getSetting(ctx.db, 'payday')).toBe('1');
  });

  it('is fine with nothing to clear', async () => {
    const ctx = await makeTestCtx();
    await expect(clearEntries(ctx)).resolves.toEqual({ entries: 0 });
  });
});

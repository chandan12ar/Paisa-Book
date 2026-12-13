import { getTxn, insertTxn } from '../../../src/data/repos/transactions';
import { deleteTxns, restoreTxns } from '../../../src/data/services/txn-actions';
import { makeTestCtx } from './testdb';

const base = {
  date: '2026-12-03',
  amount: 1000,
  direction: 'debit' as const,
  kind: 'expense' as const,
  source: 'manual' as const,
  note: 'TEST entry',
};

describe('bulk delete from select mode', () => {
  it('deletes the selected entries only, and undo brings them all back', async () => {
    const ctx = await makeTestCtx();
    const a = await insertTxn(ctx, base);
    const b = await insertTxn(ctx, base);
    const keep = await insertTxn(ctx, base);

    await deleteTxns(ctx, [a, b]);
    expect((await getTxn(ctx, a))!.deletedAt).not.toBeNull();
    expect((await getTxn(ctx, b))!.deletedAt).not.toBeNull();
    expect((await getTxn(ctx, keep))!.deletedAt).toBeNull();

    await restoreTxns(ctx, [a, b]);
    expect((await getTxn(ctx, a))!.deletedAt).toBeNull();
    expect((await getTxn(ctx, b))!.deletedAt).toBeNull();
  });

  it('does nothing for an empty selection', async () => {
    const ctx = await makeTestCtx();
    await expect(deleteTxns(ctx, [])).resolves.toBeUndefined();
    await expect(restoreTxns(ctx, [])).resolves.toBeUndefined();
  });
});

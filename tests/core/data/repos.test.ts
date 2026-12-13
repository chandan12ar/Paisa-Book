import { createAccount, listAccounts, setBalance } from '../../../src/data/repos/accounts';
import { findOrCreateMerchant, setMerchantCategory } from '../../../src/data/repos/merchants';
import {
  getTxn,
  insertTxn,
  listTxns,
  restoreTxn,
  softDeleteTxn,
  splitTxn,
  updateTxn,
} from '../../../src/data/repos/transactions';
import { ingestMessages } from '../../../src/data/services/ingest';
import { recategorise } from '../../../src/data/services/txn-actions';
import { makeTestCtx } from './testdb';

describe('repos', () => {
  it('stores account names encrypted and reads them back; seeded Cash stays readable', async () => {
    const ctx = await makeTestCtx();
    const id = await createAccount(ctx, { name: 'Salary', bank: 'unionbank', last4: '0042', type: 'savings' });
    const raw = ctx.raw.prepare('select name from accounts where id = ?').get(id) as { name: string };
    expect(raw.name.startsWith('v1:')).toBe(true);
    const list = await listAccounts(ctx);
    expect(list.map((a) => a.name)).toEqual(expect.arrayContaining(['Salary', 'Cash']));
    expect(list.find((a) => a.id === id)!.label).toBe('Salary ••0042');
  });

  it('never lets an older balance overwrite a newer one', async () => {
    const ctx = await makeTestCtx();
    const id = await createAccount(ctx, { name: 'A', bank: 'icici', last4: '0011', type: 'savings' });
    expect(await setBalance(ctx, id, 500_00, '2026-12-06T10:00:00Z')).toBe(true);
    expect(await setBalance(ctx, id, 100_00, '2026-12-05T10:00:00Z')).toBe(false);
    expect((await listAccounts(ctx)).find((a) => a.id === id)!.lastBalance).toBe(500_00);
  });

  it('finds merchants by blind index, not by plain name', async () => {
    const ctx = await makeTestCtx();
    const a = await findOrCreateMerchant(ctx, 'swiggy', 'Swiggy', false);
    const b = await findOrCreateMerchant(ctx, 'swiggy', 'Swiggy', false);
    expect(a.created).toBe(true);
    expect(b.created).toBe(false);
    expect(b.merchant.id).toBe(a.merchant.id);
    const raw = ctx.raw.prepare('select keyIndex, displayName from merchants').all() as Record<string, string>[];
    expect(JSON.stringify(raw)).not.toMatch(/swiggy/i);
    await setMerchantCategory(ctx, a.merchant.id, 'cat_food_self');
    expect((await findOrCreateMerchant(ctx, 'swiggy', 'Swiggy', false)).merchant.defaultCategoryId).toBe(
      'cat_food_self',
    );
  });

  it('adds, edits, deletes with undo, and encrypts notes', async () => {
    const ctx = await makeTestCtx();
    const id = await insertTxn(ctx, {
      date: '2026-12-06',
      amount: 250_00,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      note: 'Lunch with team',
      tags: ['#Work', 'work'],
    });
    const raw = ctx.raw.prepare('select note from transactions where id = ?').get(id) as { note: string };
    expect(raw.note).not.toContain('Lunch');
    let t = await getTxn(ctx, id);
    expect(t!.note).toBe('Lunch with team');
    expect(t!.tags).toEqual(['work']);
    await updateTxn(ctx, id, { amount: 300_00, categoryId: 'cat_food_friends' });
    t = await getTxn(ctx, id);
    expect(t!.amount).toBe(300_00);
    await softDeleteTxn(ctx, id);
    expect(await listTxns(ctx)).toHaveLength(0);
    await restoreTxn(ctx, id);
    expect(await listTxns(ctx)).toHaveLength(1);
    await expect(
      insertTxn(ctx, { date: '2026-12-06', amount: 0, direction: 'debit', kind: 'expense', source: 'manual' }),
    ).rejects.toThrow();
  });

  it('splits a transaction into parts that add up', async () => {
    const ctx = await makeTestCtx();
    const id = await insertTxn(ctx, {
      date: '2026-12-06',
      amount: 1000_00,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
    });
    await expect(
      splitTxn(ctx, id, [
        { amount: 100_00, categoryId: null },
        { amount: 100_00, categoryId: null },
      ]),
    ).rejects.toThrow(/add up/);
    const ids = await splitTxn(ctx, id, [
      { amount: 600_00, categoryId: 'cat_essentials' },
      { amount: 400_00, categoryId: 'cat_shopping' },
    ]);
    const rows = await listTxns(ctx);
    expect(ids).toHaveLength(2);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(1000_00);
    expect(new Set(rows.map((r) => r.splitGroupId)).size).toBe(1);
  });
});

describe('txn actions', () => {
  it('re-categorising teaches the merchant and fixes its other entries in review', async () => {
    const ctx = await makeTestCtx();
    await createAccount(ctx, { name: 'U', bank: 'unionbank', last4: '0042', type: 'savings' });
    const m = (amt: string, ref: string, hh: string) => ({
      text: `Rs.${amt} debited from A/c XX0042 on 06-12-26 to RAMESH CORNER UPI Ref ${ref} -Union Bank`,
      receivedAt: `2026-12-06T${hh}:00:00+05:30`,
      source: 'paste' as const,
    });
    await ingestMessages(ctx, [m('40.00', 'TEST100001', '09'), m('60.00', 'TEST100002', '17')]);
    const rows = await listTxns(ctx);
    expect(rows.every((r) => r.reviewStatus === 'needs_review')).toBe(true);
    const changed = await recategorise(ctx, rows[0]!.id, 'cat_food_self');
    expect(changed).toBe(1);
    expect((await listTxns(ctx)).every((r) => r.categoryId === 'cat_food_self' && r.reviewStatus === 'confirmed')).toBe(
      true,
    );
    await ingestMessages(ctx, [m('30.00', 'TEST100003', '19')]);
    const newest = (await listTxns(ctx)).find((r) => r.amount === 30_00)!;
    expect(newest.categoryId).toBe('cat_food_self');
    expect(newest.reviewStatus).toBe('auto');
  });
});

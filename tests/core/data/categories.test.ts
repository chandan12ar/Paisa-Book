import { loadBayes } from '../../../src/data/repos/bayes-store';
import {
  addUserRule,
  deleteUserRule,
  listCategories,
  listRuleRows,
  reorderCategories,
} from '../../../src/data/repos/categories';

import { getTxn, insertTxn } from '../../../src/data/repos/transactions';
import { findOrCreateMerchant } from '../../../src/data/repos/merchants';
import { recategoriseMany, saveTxnForm } from '../../../src/data/services/txn-actions';
import { makeTestCtx } from './testdb';

describe('category settings data', () => {
  it('adds and deletes user rules, never system rules', async () => {
    const ctx = await makeTestCtx();
    const id = await addUserRule(ctx.db, 'Cult Fit', 'cat_health');
    const rows = await listRuleRows(ctx.db);
    expect(rows.find((r) => r.id === id)?.pattern).toBe('cult fit');
    const sys = rows.find((r) => r.createdBy === 'system');
    if (sys) expect(await deleteUserRule(ctx.db, sys.id)).toBe(false);
    expect(await deleteUserRule(ctx.db, id)).toBe(true);
    expect((await listRuleRows(ctx.db)).some((r) => r.id === id)).toBe(false);
  });

  it('reorders categories', async () => {
    const ctx = await makeTestCtx();
    const ids = (await listCategories(ctx.db, { includeHidden: true })).map((c) => c.id);
    const reversed = [...ids].reverse();
    await reorderCategories(ctx.db, reversed);
    expect((await listCategories(ctx.db, { includeHidden: true })).map((c) => c.id)).toEqual(reversed);
  });

  it('bulk recategorises, confirms and trains', async () => {
    const ctx = await makeTestCtx();
    const base = {
      date: '2026-12-03',
      amount: 25000,
      direction: 'debit' as const,
      kind: 'expense' as const,
      source: 'manual' as const,
      note: 'TEST lunch',
    };
    const a = await insertTxn(ctx, { ...base, reviewStatus: 'needs_review' });
    const b = await insertTxn(ctx, { ...base, reviewStatus: 'needs_review' });
    expect(await recategoriseMany(ctx, [a, b, 'missing'], 'cat_food_self')).toBe(2);
    for (const id of [a, b]) {
      const t = (await getTxn(ctx, id))!;
      expect(t.categoryId).toBe('cat_food_self');
      expect(t.reviewStatus).toBe('confirmed');
    }
    const { model } = await loadBayes(ctx);
    expect(model.docs.cat_food_self).toBe(2);
  });
});

describe('editing a captured entry', () => {
  it('keeps its payee when the name is unchanged', async () => {
    const ctx = await makeTestCtx();
    const { merchant } = await findOrCreateMerchant(ctx, 'vpa:test0001@ybl', 'Ramesh Corner', null);
    const id = await insertTxn(ctx, {
      date: '2026-12-03',
      amount: 5000,
      direction: 'debit',
      kind: 'expense',
      source: 'sms',
      merchantId: merchant.id,
    });
    await saveTxnForm(
      ctx,
      {
        direction: 'debit',
        kind: 'expense',
        amount: 6000,
        merchantName: 'ramesh corner ',
        categoryId: 'cat_food_self',
        accountId: null,
        date: '2026-12-03',
        time: null,
        payMethod: 'upi',
        note: '',
        tags: [],
      },
      id,
    );
    expect((await getTxn(ctx, id))!.merchantId).toBe(merchant.id);
    await saveTxnForm(
      ctx,
      {
        direction: 'debit',
        kind: 'expense',
        amount: 6000,
        merchantName: 'Someone Else',
        categoryId: 'cat_food_self',
        accountId: null,
        date: '2026-12-03',
        time: null,
        payMethod: 'upi',
        note: '',
        tags: [],
      },
      id,
    );
    expect((await getTxn(ctx, id))!.merchantId).not.toBe(merchant.id);
  });
});

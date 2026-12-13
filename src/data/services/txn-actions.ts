/**
 * User actions on transactions: save from the form, re-categorise (teaches merchant memory + Bayes),
 * confirm from review, delete with undo.
 */
import { and, eq, isNull } from 'drizzle-orm';

import { train, untrain } from '../../core/categorise/bayes';
import { merchantKey } from '../../core/ingest/normalise';
import type { ForWhom } from '../../core/quicktag/for-whom';
import { transactions } from '../schema';
import { findOrCreateMerchant, getMerchant, setMerchantCategory } from '../repos/merchants';
import { loadBayes, saveBayes } from '../repos/bayes-store';
import {
  getTxn,
  insertTxn,
  restoreTxn,
  softDeleteTxn,
  syncRefundsForWhom,
  updateTxn,
  type TxnInput,
  type TxnView,
} from '../repos/transactions';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';

export interface TxnFormValues {
  direction: 'debit' | 'credit';
  kind: TxnInput['kind'];
  amount: number;
  merchantName: string;
  categoryId: string | null;
  accountId: string | null;
  date: string;
  time: string | null;
  payMethod: NonNullable<TxnInput['payMethod']>;
  note: string;
  tags: string[];
  /** Who it was for; undefined leaves it as it is. */
  forWhom?: ForWhom | null;
}

async function merchantFor(ctx: RepoCtx, name: string): Promise<string | null> {
  const key = merchantKey(name, null);
  if (!key) return null;
  return (await findOrCreateMerchant(ctx, key, name.trim(), null)).merchant.id;
}

function bayesInput(t: Pick<TxnView, 'merchantName' | 'merchantRaw' | 'note' | 'amount' | 'date' | 'time'>) {
  return {
    merchant: t.merchantName ?? t.merchantRaw,
    vpa: null,
    note: t.note,
    amount: t.amount,
    date: t.date,
    time: t.time,
  };
}

/** Teaches the category model from a change the user made. Call inside a withTransaction. */
export async function learnCategory(ctx: RepoCtx, before: TxnView | null, after: TxnView): Promise<void> {
  return learn(ctx, before, after);
}

async function learn(ctx: RepoCtx, before: TxnView | null, after: TxnView): Promise<void> {
  if (!after.categoryId || after.direction !== 'debit') return;
  const { model, ok } = await loadBayes(ctx);
  if (!ok) return; // never overwrite a model we could not read
  if (before?.categoryId && before.reviewStatus === 'confirmed') untrain(model, bayesInput(before), before.categoryId);
  train(model, bayesInput(after), after.categoryId);
  await saveBayes(ctx, model);
}

export async function saveTxnForm(ctx: RepoCtx, values: TxnFormValues, id?: string): Promise<string> {
  return withTransaction(ctx, async () => {
    const before = id ? await getTxn(ctx, id) : null;
    const typed = values.merchantName.trim();
    // Keep the captured payee (keyed by its UPI id) when the name was not changed in the form;
    // otherwise an edit would move the entry to a new, name-keyed payee and lose its history.
    const sameAsBefore =
      !!before?.merchantId && (before.merchantName ?? '').trim().toLowerCase() === typed.toLowerCase();
    const merchantId = !typed ? null : sameAsBefore ? before!.merchantId : await merchantFor(ctx, typed);
    const fields = {
      date: values.date,
      time: values.time,
      amount: values.amount,
      direction: values.direction,
      kind: values.kind,
      accountId: values.accountId,
      merchantId,
      categoryId: values.categoryId,
      payMethod: values.payMethod,
      note: values.note,
      tags: values.tags,
      reviewStatus: 'confirmed' as const,
      confidence: 100,
      excludedFromSpend: values.kind === 'transfer' || values.kind === 'card_payment',
      ...(values.forWhom !== undefined ? { forWhom: values.forWhom } : {}),
      // Saving from the form counts as the user having looked at it: Quick tag won't ask about it again.
      taggedAt: before?.taggedAt ?? new Date().toISOString(),
    };
    if (id) {
      await updateTxn(ctx, id, fields);
      if (values.forWhom !== undefined) await syncRefundsForWhom(ctx, id, values.forWhom);
      const after = await getTxn(ctx, id);
      if (after && before?.categoryId !== after.categoryId) await learn(ctx, before, after);
      return id;
    }
    const newId = await insertTxn(ctx, { ...fields, source: 'manual' });
    const after = await getTxn(ctx, newId);
    if (after) await learn(ctx, null, after);
    return newId;
  });
}

/**
 * Change a category. With remember=true the merchant keeps it (future messages use it) and other entries
 * from the same merchant still waiting for review get it too. Returns how many other entries changed.
 */
export async function recategorise(ctx: RepoCtx, id: string, categoryId: string, remember = true): Promise<number> {
  return withTransaction(ctx, async () => {
    const before = await getTxn(ctx, id);
    if (!before) return 0;
    await updateTxn(ctx, id, { categoryId, reviewStatus: 'confirmed', confidence: 100 });
    const after = await getTxn(ctx, id);
    if (after) await learn(ctx, before, after);
    let others = 0;
    if (remember && before.merchantId) {
      await setMerchantCategory(ctx, before.merchantId, categoryId);
      const pending = await ctx.db
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.merchantId, before.merchantId),
            eq(transactions.reviewStatus, 'needs_review'),
            isNull(transactions.deletedAt),
          ),
        )
        .all();
      for (const p of pending) {
        if (p.id === id) continue;
        await updateTxn(ctx, p.id, { categoryId, reviewStatus: 'confirmed', confidence: 98 });
        others++;
      }
    }
    return others;
  });
}

/**
 * Bulk change from Activity's select mode. Each entry is confirmed and trained on; merchants are not
 * remembered, because a mixed selection says nothing about any one merchant.
 */
export async function recategoriseMany(ctx: RepoCtx, ids: readonly string[], categoryId: string): Promise<number> {
  return withTransaction(ctx, async () => {
    let n = 0;
    for (const id of ids) {
      const before = await getTxn(ctx, id);
      if (!before || before.deletedAt) continue;
      await updateTxn(ctx, id, { categoryId, reviewStatus: 'confirmed', confidence: 100 });
      const after = await getTxn(ctx, id);
      if (after) await learn(ctx, before, after);
      n++;
    }
    return n;
  });
}

/** Confirm what the app guessed (review swipe right). Counts as a training example. */
export async function confirmTxn(ctx: RepoCtx, id: string): Promise<void> {
  await withTransaction(ctx, async () => {
    const t = await getTxn(ctx, id);
    if (!t) return;
    await updateTxn(ctx, id, { reviewStatus: 'confirmed' });
    if (t.categoryId) await learn(ctx, null, { ...t, reviewStatus: 'confirmed' });
    if (t.merchantId && t.categoryId) {
      const m = await getMerchant(ctx, t.merchantId);
      if (m && !m.defaultCategoryId && t.confidence < 85) await setMerchantCategory(ctx, t.merchantId, t.categoryId);
    }
  });
}

export async function deleteTxn(ctx: RepoCtx, id: string): Promise<void> {
  await softDeleteTxn(ctx, id);
}

/** Deletes several entries at once (all or none), for select mode on Activity. Undo with restoreTxns. */
export async function deleteTxns(ctx: RepoCtx, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTransaction(ctx, async () => {
    for (const id of ids) await softDeleteTxn(ctx, id);
  });
}

/** Brings back entries removed by deleteTxns. */
export async function restoreTxns(ctx: RepoCtx, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await withTransaction(ctx, async () => {
    for (const id of ids) await restoreTxn(ctx, id);
  });
}

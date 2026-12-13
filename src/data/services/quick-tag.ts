/**
 * Quick tag: right after a captured payment, ask what it was, who it was for and an optional note.
 * Which entries qualify is decided in core/quicktag/queue.ts; this file loads them, suggests answers
 * (what was picked last time for the same payee, else the automatic category) and saves them.
 */
import { and, desc, eq, gte, inArray, isNotNull, isNull, ne } from 'drizzle-orm';

import { PEOPLE_CATEGORY_ID } from '../../core/categorise/defaults';
import { alignCategoryFor, forWhomFromCategoryName, type ForWhom } from '../../core/quicktag/for-whom';
import { QUICK_TAG_SOURCES, QUICK_TAG_WINDOW_HOURS, quickTagQueue } from '../../core/quicktag/queue';
import { listCategories } from '../repos/categories';
import { getMerchant, setMerchantCategory } from '../repos/merchants';
import { getTxn, syncRefundsForWhom, updateTxn, type TxnSource, type TxnView } from '../repos/transactions';
import { transactions } from '../schema';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';
import { learnCategory } from './txn-actions';

async function candidateRows(ctx: RepoCtx, now: Date) {
  const since = new Date(now.getTime() - QUICK_TAG_WINDOW_HOURS * 3_600_000).toISOString();
  return ctx.db
    .select({
      id: transactions.id,
      date: transactions.date,
      time: transactions.time,
      createdAt: transactions.createdAt,
      source: transactions.source,
      direction: transactions.direction,
      kind: transactions.kind,
      taggedAt: transactions.taggedAt,
      quickTagSkippedAt: transactions.quickTagSkippedAt,
      deletedAt: transactions.deletedAt,
    })
    .from(transactions)
    .where(
      and(
        isNull(transactions.taggedAt),
        isNull(transactions.quickTagSkippedAt),
        isNull(transactions.deletedAt),
        gte(transactions.createdAt, since),
        inArray(transactions.source, QUICK_TAG_SOURCES as TxnSource[]),
      ),
    )
    .all();
}

/** Ids waiting for a Quick tag, newest payment first, leaving out `skip` (already shown this session). */
export async function quickTagQueueIds(
  ctx: RepoCtx,
  now: Date = new Date(),
  skip: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  return quickTagQueue(await candidateRows(ctx, now), now, skip);
}

/** How many captured payments are still waiting for a Quick tag (the Activity tab badge). */
export async function countUntagged(ctx: RepoCtx, now: Date = new Date()): Promise<number> {
  return (await quickTagQueueIds(ctx, now)).length;
}

export interface QuickTagSuggestion {
  categoryId: string | null;
  forWhom: ForWhom | null;
  /** True when it repeats what was picked last time for the same payee. */
  fromMemory: boolean;
}

/** What to preselect: the last answer for the same payee, else the automatic category. */
export async function quickTagSuggestion(ctx: RepoCtx, txn: TxnView): Promise<QuickTagSuggestion> {
  const cats = await listCategories(ctx.db, { includeHidden: true });
  if (txn.merchantId) {
    const last = await ctx.db
      .select({ categoryId: transactions.categoryId, forWhom: transactions.forWhom })
      .from(transactions)
      .where(
        and(
          eq(transactions.merchantId, txn.merchantId),
          ne(transactions.id, txn.id),
          isNotNull(transactions.taggedAt),
          isNotNull(transactions.forWhom),
          isNull(transactions.deletedAt),
        ),
      )
      .orderBy(desc(transactions.taggedAt))
      .get();
    if (last) {
      const a = alignCategoryFor(last.categoryId, last.forWhom ?? null, cats);
      return { categoryId: a.categoryId, forWhom: a.forWhom, fromMemory: true };
    }
  }
  const name = txn.categoryId ? cats.find((c) => c.id === txn.categoryId)?.name : undefined;
  return {
    categoryId: txn.categoryId,
    forWhom: txn.forWhom ?? (name ? forWhomFromCategoryName(name) : null),
    fromMemory: false,
  };
}

/** Categories of recent spending, most recent first (duplicates removed), for the sheet's first buttons. */
export async function recentCategoryIds(ctx: RepoCtx, limit = 40): Promise<string[]> {
  const rows = await ctx.db
    .select({ c: transactions.categoryId })
    .from(transactions)
    .where(
      and(
        eq(transactions.direction, 'debit'),
        eq(transactions.kind, 'expense'),
        isNotNull(transactions.categoryId),
        isNull(transactions.deletedAt),
      ),
    )
    .orderBy(desc(transactions.updatedAt))
    .limit(limit)
    .all();
  return [...new Set(rows.map((r) => r.c!))];
}

export interface QuickTagAnswer {
  categoryId: string | null;
  forWhom: ForWhom | null;
  /** The note box's text; empty clears the note. */
  note: string;
}

/**
 * After the user picked a category (Quick tag sheet or Shortcut): teach the category model and make it the
 * payee's usual category (not for people, who get paid for all sorts of things). Runs inside the caller's
 * open transaction; never opens one.
 */
export async function rememberCategoryChoice(ctx: RepoCtx, before: TxnView, after: TxnView): Promise<void> {
  if (!after.categoryId || after.categoryId === before.categoryId) return;
  await learnCategory(ctx, before, after);
  // People (known, or guessed: filed under People) get paid for all sorts of things: don't remember those.
  if (before.merchantId && before.categoryId !== PEOPLE_CATEGORY_ID) {
    const m = await getMerchant(ctx, before.merchantId);
    if (m && m.isPerson !== true) await setMerchantCategory(ctx, before.merchantId, after.categoryId);
  }
}

/**
 * Saves the answers in one transaction. A changed category is confirmed, teaches the category model and
 * becomes the payee's usual category (not for people, who get paid for all sorts of things).
 */
export async function saveQuickTag(ctx: RepoCtx, id: string, answer: QuickTagAnswer): Promise<void> {
  await withTransaction(ctx, async () => {
    const before = await getTxn(ctx, id);
    if (!before || before.deletedAt) return;
    const cats = await listCategories(ctx.db, { includeHidden: true });
    const a = alignCategoryFor(answer.categoryId ?? before.categoryId, answer.forWhom, cats);
    const changed = a.categoryId !== before.categoryId && a.categoryId != null;
    await updateTxn(ctx, id, {
      forWhom: a.forWhom,
      note: answer.note,
      taggedAt: new Date().toISOString(),
      ...(changed ? { categoryId: a.categoryId, reviewStatus: 'confirmed' as const, confidence: 100 } : {}),
    });
    await syncRefundsForWhom(ctx, id, a.forWhom);
    if (!changed) return;
    const after = await getTxn(ctx, id);
    if (after) await rememberCategoryChoice(ctx, before, after);
  });
}

/**
 * Skip: stop asking about these entries. They stay untagged (taggedAt null), so if the Shortcut's answer
 * arrives later it still applies; the separate skipped mark keeps them out of the sheet's queue.
 */
export async function skipQuickTags(ctx: RepoCtx, ids: readonly string[]): Promise<void> {
  if (!ids.length) return;
  await withTransaction(ctx, async () => {
    await ctx.db
      .update(transactions)
      .set({ quickTagSkippedAt: new Date().toISOString() })
      .where(
        and(inArray(transactions.id, [...ids]), isNull(transactions.taggedAt), isNull(transactions.quickTagSkippedAt)),
      );
  });
}

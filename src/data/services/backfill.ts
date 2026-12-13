/**
 * Quick tag data step (idempotent, safe to run any number of times). Migration 0001 filled "for whom" for
 * the three built-in food categories and marked every older entry as handled, but only once, and only for
 * rows that were already in the database. This step does the same work in code, so it also covers:
 *  - food categories the user made (cat_u_*, e.g. "Snacks – Friends"), matched by name;
 *  - a backup from before Quick tag, restored after the migration ran (its rows come back untagged).
 *
 * It opens no transaction of its own: call it inside one (backup restore) or on its own (startup, from
 * seed()). It never touches an entry that is still waiting for its Quick tag.
 */
import { and, inArray, isNotNull, isNull, lt, or, sql } from 'drizzle-orm';

import { forWhomFromCategoryName } from '../../core/quicktag/for-whom';
import { QUICK_TAG_WINDOW_HOURS } from '../../core/quicktag/queue';
import { categories, transactions } from '../schema';
import type { AppDb } from '../types';

export interface BackfillOptions {
  /**
   * Treat every untagged entry as handled, however recent (a backup made before Quick tag existed: none of
   * its entries were ever meant to be asked about). Otherwise only entries older than the Quick tag window.
   */
  allUntagged?: boolean;
  now?: Date;
}

export async function backfillQuickTagData(db: AppDb, opts: BackfillOptions = {}): Promise<void> {
  const now = opts.now ?? new Date();
  const cutoff = new Date(now.getTime() - QUICK_TAG_WINDOW_HOURS * 3_600_000).toISOString();
  // Entries that will not be asked about: already answered or skipped, or past the window.
  const settled = opts.allUntagged
    ? undefined
    : or(
        isNotNull(transactions.taggedAt),
        isNotNull(transactions.quickTagSkippedAt),
        lt(transactions.createdAt, cutoff),
      );

  const cats = await db.select({ id: categories.id, name: categories.name }).from(categories).all();
  const byWho = new Map<string, string[]>();
  for (const c of cats) {
    const who = forWhomFromCategoryName(c.name);
    if (who) byWho.set(who, [...(byWho.get(who) ?? []), c.id]);
  }
  for (const [who, ids] of byWho) {
    await db
      .update(transactions)
      .set({ forWhom: who as 'self' | 'family' | 'friends' })
      .where(and(inArray(transactions.categoryId, ids), isNull(transactions.forWhom), settled));
  }

  await db
    .update(transactions)
    .set({ taggedAt: sql`${transactions.updatedAt}` })
    .where(
      and(
        isNull(transactions.taggedAt),
        isNull(transactions.quickTagSkippedAt),
        opts.allUntagged ? undefined : lt(transactions.createdAt, cutoff),
      ),
    );
}

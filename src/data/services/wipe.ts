/** "Delete all data": empties every table in one transaction and puts back the built-in categories. */
import { isNull, sql } from 'drizzle-orm';

import { SNAPSHOT_TABLES } from '../../core/backup/format';
import { transactions } from '../schema';
import { seed } from '../seed';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';

const EXTRA_TABLES = ['inbox_messages', 'alerts_log'] as const;

/**
 * Empties every table and re-seeds in one transaction (all or nothing), then VACUUMs so deleted rows
 * don't linger in free pages. The caller also rotates the device keys, so any leftover ciphertext is junk.
 */
export async function wipeAllData(ctx: RepoCtx): Promise<void> {
  await withTransaction(ctx, async () => {
    for (const t of [...EXTRA_TABLES, ...[...SNAPSHOT_TABLES].reverse()]) {
      await ctx.db.run(sql`DELETE FROM ${sql.identifier(t)}`);
    }
    await seed(ctx.db as unknown as Parameters<typeof seed>[0]);
  });
  await compact(ctx);
}

/** What "Start fresh" removed (shown in its confirmation toast). */
export interface ClearEntriesResult {
  entries: number;
}

/**
 * "Start fresh": removes every entry and pasted or captured message, but keeps the setup: accounts, categories
 * and rules, what it learned about payees, EMIs and bills (with their paid or missed marks), income, lent or borrowed, goals, budgets, settings and the auto-capture pairing. For testing in one
 * month and starting clean in the next.
 */
export async function clearEntries(ctx: RepoCtx): Promise<ClearEntriesResult> {
  let entries = 0;
  await withTransaction(ctx, async () => {
    const row = await ctx.db
      .select({ n: sql<number>`count(*)` })
      .from(transactions)
      .where(isNull(transactions.deletedAt))
      .get();
    entries = Number(row?.n ?? 0);
    await ctx.db.run(sql`DELETE FROM transactions`);
    await ctx.db.run(sql`DELETE FROM inbox_messages`);
    await ctx.db.run(sql`DELETE FROM alerts_log`);
    // Paid EMIs stay paid (they were), they just no longer point at entries that are gone.
    await ctx.db.run(sql`UPDATE instalments SET paidTxnIds = '[]' WHERE paidTxnIds <> '[]'`);
  });
  await compact(ctx);
  return { entries };
}

/**
 * VACUUM so deleted rows don't linger in free pages. Best effort: the delete has already committed, and
 * some storage backends (the web app's) refuse VACUUM, which must not read as "nothing was cleared".
 */
async function compact(ctx: RepoCtx): Promise<void> {
  try {
    await ctx.db.run(sql`VACUUM`);
  } catch {
    // Rows are gone either way; the free pages are reused by later writes.
  }
}

/** "Delete all data": empties every table in one transaction and puts back the built-in categories. */
import { sql } from 'drizzle-orm';

import { SNAPSHOT_TABLES } from '../../core/backup/format';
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
  await ctx.db.run(sql`VACUUM`);
}

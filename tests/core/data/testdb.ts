/** In-memory SQLite (node:sqlite) behind Drizzle's proxy driver, with the real migrations applied. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';

import { drizzle } from 'drizzle-orm/sqlite-proxy';

import * as schema from '../../../src/data/schema';
import { seed } from '../../../src/data/seed';
import type { AppDb, RepoCtx } from '../../../src/data/types';

export async function makeTestCtx(): Promise<RepoCtx & { raw: DatabaseSync }> {
  const raw = new DatabaseSync(':memory:');
  const sqlText = readFileSync(join(__dirname, '../../../src/data/migrations/0000_init.sql'), 'utf8');
  for (const stmt of sqlText.split('--> statement-breakpoint')) if (stmt.trim()) raw.exec(stmt);
  const db = drizzle(
    async (q, params, method) => {
      const st = raw.prepare(q);
      const args = params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p)) as never[];
      if (method === 'run') {
        st.run(...args);
        return { rows: [] };
      }
      st.setReturnArrays(true);
      if (method === 'get') return { rows: (st.get(...args) as unknown[] | undefined) ?? (undefined as never) };
      return { rows: st.all(...args) as unknown as unknown[][] };
    },
    { schema },
  ) as unknown as AppDb;
  const keys = { dataKey: new Uint8Array(32).fill(7), indexKey: new Uint8Array(32).fill(9) };
  await seed(db as never);
  return { db, keys, raw };
}

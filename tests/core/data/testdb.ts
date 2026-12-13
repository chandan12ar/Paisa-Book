/** In-memory SQLite (node:sqlite) behind Drizzle's proxy driver, with the real migrations applied. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';

import { drizzle } from 'drizzle-orm/sqlite-proxy';

import * as schema from '../../../src/data/schema';
import { seed } from '../../../src/data/seed';
import type { AppDb, RepoCtx } from '../../../src/data/types';

const MIGRATIONS_DIR = join(__dirname, '../../../src/data/migrations');

/** Applies the real migrations in journal order (as the app does at start), optionally only the first `upTo`. */
export function applyMigrations(raw: DatabaseSync, upTo?: number): void {
  const journal = JSON.parse(readFileSync(join(MIGRATIONS_DIR, 'meta/_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  };
  for (const e of journal.entries.filter((x) => upTo == null || x.idx < upTo)) {
    const sqlText = readFileSync(join(MIGRATIONS_DIR, `${e.tag}.sql`), 'utf8');
    for (const stmt of sqlText.split('--> statement-breakpoint')) if (stmt.trim()) raw.exec(stmt);
  }
}

/** A fresh in-memory database with the migrations applied; `seed: false` leaves it empty (old-install tests). */
export async function makeTestCtx(opts: { seed?: boolean } = {}): Promise<RepoCtx & { raw: DatabaseSync }> {
  const raw = new DatabaseSync(':memory:');
  applyMigrations(raw);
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
  if (opts.seed !== false) await seed(db as never);
  return { db, keys, raw };
}

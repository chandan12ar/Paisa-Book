/**
 * Build and apply backup snapshots. Encryption lives in core/backup/crypto.ts; this file only moves rows.
 * Restore replaces everything in one transaction, after the file has been decrypted and validated, so a
 * failure leaves the current data untouched.
 */
import { sql } from 'drizzle-orm';

import {
  DEVICE_ONLY_SETTINGS,
  SNAPSHOT_TABLES,
  validateSnapshot,
  type Row,
  type Snapshot,
  type SnapshotTable,
} from '../../core/backup/format';
import { fromBase64, toBase64 } from '../../security/base64';
import { withTransaction } from '../tx';
import type { Keys, RepoCtx } from '../types';
import { backfillQuickTagData } from './backfill';

/** expo-sqlite returns row objects; the proxy driver used in tests returns arrays. Accept both. */
function toObjects(rows: unknown[], cols: string[]): Row[] {
  return rows.map((r) =>
    Array.isArray(r) ? Object.fromEntries(cols.map((c, i) => [c, (r[i] ?? null) as Row[string]])) : (r as Row),
  );
}

async function columnsOf(ctx: RepoCtx, table: SnapshotTable): Promise<string[]> {
  const rows = (await ctx.db.all(sql`SELECT name FROM pragma_table_info(${table})`)) as unknown[];
  return toObjects(rows, ['name']).map((r) => String(r.name));
}

export async function exportSnapshot(ctx: RepoCtx, now = new Date()): Promise<Snapshot> {
  const tables = {} as Record<SnapshotTable, Row[]>;
  for (const t of SNAPSHOT_TABLES) {
    const cols = await columnsOf(ctx, t);
    const raw = (await ctx.db.all(
      sql`SELECT ${sql.join(
        cols.map((c) => sql.identifier(c)),
        sql`, `,
      )} FROM ${sql.identifier(t)}`,
    )) as unknown[];
    let rows = toObjects(raw, cols);
    if (t === 'settings') rows = rows.filter((r) => !DEVICE_ONLY_SETTINGS.includes(String(r.key)));
    tables[t] = rows;
  }
  return {
    app: 'paisa-book',
    v: 1,
    createdAt: now.toISOString(),
    keys: { dataKey: toBase64(ctx.keys.dataKey), indexKey: toBase64(ctx.keys.indexKey) },
    tables,
  };
}

/**
 * Replaces all ledger data with the snapshot's. Returns the snapshot's keys: the caller must store them in
 * the Keychain (and swap them into the running app) because the restored rows are encrypted with them.
 */
/** The keys a valid snapshot carries (checked for size). */
export function snapshotKeys(raw: unknown): Keys {
  const snap = validateSnapshot(raw);
  const keys = { dataKey: fromBase64(snap.keys.dataKey), indexKey: fromBase64(snap.keys.indexKey) };
  if (keys.dataKey.length !== 32 || keys.indexKey.length !== 32) throw new Error('snapshot keys are the wrong size');
  return keys;
}

export async function applySnapshot(ctx: RepoCtx, raw: unknown): Promise<Keys> {
  const snap = validateSnapshot(raw);
  const keys = { dataKey: fromBase64(snap.keys.dataKey), indexKey: fromBase64(snap.keys.indexKey) };
  if (keys.dataKey.length !== 32 || keys.indexKey.length !== 32) throw new Error('snapshot keys are the wrong size');
  const known = new Map<SnapshotTable, Set<string>>();
  for (const t of SNAPSHOT_TABLES) known.set(t, new Set(await columnsOf(ctx, t)));

  await withTransaction(ctx, async () => {
    // Children first, so foreign keys (if enabled) never see an orphan.
    for (const t of [...SNAPSHOT_TABLES].reverse()) {
      if (t === 'settings') {
        await ctx.db.run(
          sql`DELETE FROM settings WHERE key NOT IN (${sql.join(
            DEVICE_ONLY_SETTINGS.map((k) => sql`${k}`),
            sql`, `,
          )})`,
        );
      } else {
        await ctx.db.run(sql`DELETE FROM ${sql.identifier(t)}`);
      }
    }
    await ctx.db.run(sql`DELETE FROM inbox_messages`);
    await ctx.db.run(sql`DELETE FROM alerts_log`);
    for (const t of SNAPSHOT_TABLES) {
      const cols = known.get(t)!;
      for (const row of snap.tables[t]) {
        if (t === 'settings' && DEVICE_ONLY_SETTINGS.includes(String(row.key))) continue;
        const entries = Object.entries(row).filter(([k]) => cols.has(k));
        if (entries.length === 0) continue;
        await ctx.db.run(
          sql`INSERT INTO ${sql.identifier(t)} (${sql.join(
            entries.map(([k]) => sql.identifier(k)),
            sql`, `,
          )}) VALUES (${sql.join(
            entries.map(([, v]) => sql`${v}`),
            sql`, `,
          )})`,
        );
      }
    }
    // Quick tag data step. A backup from before Quick tag has no taggedAt on its entries: none of them were
    // ever meant to be asked about, so they all count as handled (what migration 0001 did on upgrade).
    const preQuickTag = snap.tables.transactions.some((r) => !('taggedAt' in r));
    await backfillQuickTagData(ctx.db, { allUntagged: preQuickTag });
  });
  return keys;
}

/**
 * What goes inside an encrypted backup. Rows are copied as stored (sensitive columns stay field-encrypted),
 * together with the two device keys that decrypt them, so a restore on a new phone needs no re-encryption.
 * Raw bank messages (inbox) and the alert log are left out on purpose: they are not needed to rebuild the ledger.
 */
export const SNAPSHOT_TABLES = [
  'accounts',
  'categories',
  'merchants',
  'transactions',
  'category_rules',
  'obligations',
  'instalments',
  'income_sources',
  'lends',
  'lend_payments',
  'goals',
  'goal_payments',
  'budgets',
  'settings',
] as const;

export type SnapshotTable = (typeof SNAPSHOT_TABLES)[number];
export type Row = Record<string, string | number | null>;

export interface Snapshot {
  app: 'paisa-book';
  v: 1;
  createdAt: string;
  keys: { dataKey: string; indexKey: string };
  tables: Record<SnapshotTable, Row[]>;
}

/** Settings that belong to this phone only and must not travel in a backup. */
/** Never leave or replace this phone's own values: relay state, and the lock, theme and privacy prefs (ui_prefs). */
export const DEVICE_ONLY_SETTINGS = [
  'relay_url',
  'relay_last_sync',
  'relay_last_message',
  'relay_last_error',
  'lock_enabled',
  'ui_prefs',
];

export function validateSnapshot(x: unknown): Snapshot {
  const s = x as Partial<Snapshot>;
  if (!s || s.app !== 'paisa-book' || s.v !== 1 || typeof s.createdAt !== 'string')
    throw new Error('not a Paisa Book snapshot');
  if (!s.keys || typeof s.keys.dataKey !== 'string' || typeof s.keys.indexKey !== 'string')
    throw new Error('snapshot has no keys');
  if (!s.tables || typeof s.tables !== 'object') throw new Error('snapshot has no tables');
  for (const t of SNAPSHOT_TABLES) {
    const rows = (s.tables as Record<string, unknown>)[t];
    if (!Array.isArray(rows)) throw new Error(`snapshot table ${t} missing`);
    for (const r of rows) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`bad row in ${t}`);
      for (const [k, v] of Object.entries(r as object)) {
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(k)) throw new Error(`bad column in ${t}`);
        if (v !== null && typeof v !== 'string' && typeof v !== 'number') throw new Error(`bad value in ${t}.${k}`);
      }
    }
  }
  return s as Snapshot;
}

export function snapshotCounts(s: Snapshot): {
  transactions: number;
  accounts: number;
  obligations: number;
  from: string | null;
  to: string | null;
} {
  const dates = s.tables.transactions
    .map((r) => String(r.date ?? ''))
    .filter(Boolean)
    .sort();
  return {
    transactions: s.tables.transactions.length,
    accounts: s.tables.accounts.length,
    obligations: s.tables.obligations.length,
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
  };
}

/**
 * Data-layer context. Repos take a RepoCtx so they run against expo-sqlite in the app and against
 * node:sqlite (through Drizzle's proxy driver) in tests. Keys come from the Keychain (src/security/keys.ts).
 */
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

export type AppDb = BaseSQLiteDatabase<'sync' | 'async', any, typeof schema>;

export interface Keys {
  dataKey: Uint8Array;
  indexKey: Uint8Array;
}

export interface RepoCtx {
  db: AppDb;
  keys: Keys;
}

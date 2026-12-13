/**
 * Database handle. expo-sqlite + Drizzle; the file lives in the app sandbox (iOS Data Protection).
 * In Expo Go, sensitive text columns are field-encrypted by the repos (src/security/fieldcrypt.ts).
 */
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

export const DB_NAME = 'paisa-book.db';

export const sqlite = openDatabaseSync(DB_NAME, { enableChangeListener: true });
sqlite.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;

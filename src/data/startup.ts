/** Opens the database and applies migrations (iPhone app: expo-sqlite). Web: startup.web.ts. */
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';

import { db } from './db';
import migrations from './migrations/migrations';

export function useDatabase(): { success: boolean; error?: Error } {
  return useMigrations(db, migrations);
}

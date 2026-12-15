/** Opens the web database (src/data/db.web.ts) and applies the same migrations as the iPhone app. */
import { useEffect, useState } from 'react';

import { db, openDb } from './db.web';
import migrations from './migrations/migrations';

interface MigrationFiles {
  journal: { entries: { idx: number; when: number; tag: string; breakpoints: boolean }[] };
  migrations: Record<string, string>;
}

/** Same conversion as drizzle-orm/expo-sqlite/migrator, so both apps record migrations the same way. */
function readMigrations({ journal, migrations: files }: MigrationFiles) {
  return journal.entries.map((e) => {
    const query = files[`m${e.idx.toString().padStart(4, '0')}`];
    if (!query) throw new Error(`Missing migration: ${e.tag}`);
    return { sql: query.split('--> statement-breakpoint'), bps: e.breakpoints, folderMillis: e.when, hash: '' };
  });
}

export async function openAndMigrate(): Promise<void> {
  await openDb();
  const d = db as unknown as {
    dialect: { migrate: (m: ReturnType<typeof readMigrations>, s: unknown) => void };
    session: unknown;
  };
  d.dialect.migrate(readMigrations(migrations as unknown as MigrationFiles), d.session);
}

export function useDatabase(): { success: boolean; error?: Error } {
  const [state, setState] = useState<{ success: boolean; error?: Error }>({ success: false });
  useEffect(() => {
    openAndMigrate().then(
      () => setState({ success: true }),
      (e: unknown) => setState({ success: false, error: e instanceof Error ? e : new Error(String(e)) }),
    );
  }, []);
  return state;
}

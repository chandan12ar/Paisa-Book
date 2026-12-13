import { sql } from 'drizzle-orm';

import { DEFAULT_CATEGORIES, SEED_RULES } from '../core/categorise/defaults';
import type { Db } from './db';
import { accounts, categories, categoryRules } from './schema';

/** Idempotent first-launch seed: built-in categories, system rules and a Cash wallet. */
export async function seed(db: Db): Promise<void> {
  await db
    .insert(categories)
    .values(DEFAULT_CATEGORIES.map((c, i) => ({ ...c, isBuiltIn: true, sortOrder: i })))
    .onConflictDoNothing();

  // Ids come from the content, so adding patterns in a later version never collides with older rows.
  const rules = SEED_RULES.flatMap((r) =>
    r.patterns.map((p) => ({
      id: `rule_sys_${r.categoryId}_${p.trim().replace(/[^a-z0-9]+/gi, '_')}`,
      pattern: p,
      field: 'any' as const,
      categoryId: r.categoryId,
      priority: 0,
      createdBy: 'system' as const,
    })),
  );
  await db.insert(categoryRules).values(rules).onConflictDoNothing();

  await db
    .insert(accounts)
    .values({ id: 'acc_cash', name: 'Cash', bank: 'cash', type: 'cash', sortOrder: 999 })
    .onConflictDoNothing();
  await db.run(sql`SELECT 1`);
}

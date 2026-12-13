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

  const rules = SEED_RULES.flatMap((r, ri) =>
    r.patterns.map((p, pi) => ({
      id: `rule_sys_${ri}_${pi}`,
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

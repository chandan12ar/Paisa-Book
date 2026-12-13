import { sql } from 'drizzle-orm';

import { DEFAULT_CATEGORIES, SEED_RULES } from '../core/categorise/defaults';
import type { Db } from './db';
import { accounts, categories, categoryRules } from './schema';
import { backfillQuickTagData } from './services/backfill';
import type { AppDb } from './types';

/**
 * Idempotent seed, run at every start after the migrations: built-in categories, system rules, a Cash wallet,
 * and the Quick tag data step (fills "for whom" for food categories by name, marks old entries handled).
 */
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
  await backfillQuickTagData(db as unknown as AppDb);
}

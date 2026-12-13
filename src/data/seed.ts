import { sql } from 'drizzle-orm';

import { DEFAULT_CATEGORIES, SEED_RULES, seedRuleId } from '../core/categorise/defaults';
import type { Db } from './db';
import { accounts, categories, categoryRules } from './schema';
import { backfillQuickTagData } from './services/backfill';
import { upgradeCategories } from './services/category-upgrade';
import type { AppDb } from './types';
import { safeLog } from '../security/privacy';

/**
 * Idempotent seed, run at every start after the migrations: built-in categories, system rules, a Cash wallet,
 * the category set upgrade (renames, new order, Fuel folded into Vehicle; see services/category-upgrade.ts),
 * and the Quick tag data step (fills "for whom" for food categories by name, marks old entries handled).
 */
export async function seed(db: Db): Promise<void> {
  await db
    .insert(categories)
    .values(
      DEFAULT_CATEGORIES.map((c, i) => ({
        id: c.id,
        name: c.name,
        emoji: c.emoji,
        color: c.color,
        group: c.group,
        hidden: c.hidden ?? false,
        isBuiltIn: true,
        sortOrder: i,
      })),
    )
    .onConflictDoNothing();

  // Ids come from the content, so adding patterns in a later version never collides with older rows.
  const rules = SEED_RULES.flatMap((r) =>
    r.patterns.map((p) => ({
      id: seedRuleId(r.categoryId, p),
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
  // A failed upgrade rolls itself back and is tried again next start; it must never stop the app opening.
  await upgradeCategories(db as unknown as AppDb).catch((e: unknown) => safeLog('category upgrade failed', String(e)));
  await backfillQuickTagData(db as unknown as AppDb);
}

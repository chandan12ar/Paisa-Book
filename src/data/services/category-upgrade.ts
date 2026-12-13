/**
 * Moves an install to the current default category set (Dec 2026: the owner's own list). Runs at every start,
 * right after seed() has inserted any missing defaults, and is safe to run any number of times.
 *
 * Every start (sync of things the user cannot edit):
 *  - built-in categories carry their default group;
 *  - built-in (system) rules mirror SEED_RULES: rules for patterns that moved or were dropped are removed.
 *
 * Once per category set version (flag in settings, so a restored older backup is upgraded again):
 *  - renames a built-in only while it still has an earlier default name (his own renames survive);
 *  - recolours a built-in only while it still has the earlier default colour;
 *  - writes the new order (or, if he arranged them himself, keeps his order and slots the new ones in);
 *  - folds Fuel into Vehicle: entries, his rules, payee memory and the monthly limit move; Fuel is hidden
 *    but kept, so old backups and imports still resolve. The learned model's Fuel counts move on its next
 *    load (it is encrypted and start-up has no keys here).
 * It all runs under one savepoint: everything lands, or nothing does (and the next start tries again).
 */
import { and, eq, isNull, notInArray, sql } from 'drizzle-orm';

import { DEFAULT_CATEGORIES, SEED_RULES, seedRuleId, type CategorySeed } from '../../core/categorise/defaults';
import { CATEGORY_SET_VERSION, planCategoryOrder } from '../../core/categorise/upgrade';
import { categories, categoryRules, merchants, transactions } from '../schema';
import { getJson, getSetting, setJson, setSetting, SETTING_KEYS } from '../repos/settings';
import type { AppDb } from '../types';

/**
 * All or nothing, whether or not a transaction is already open: seed() runs on its own at start-up but inside
 * "Delete all data"'s transaction (withTransaction would wait on itself there). A savepoint works in both.
 */
async function atomically(db: AppDb, fn: () => Promise<void>): Promise<void> {
  await db.run(sql`SAVEPOINT category_upgrade`);
  try {
    await fn();
    await db.run(sql`RELEASE category_upgrade`);
  } catch (e) {
    await db.run(sql`ROLLBACK TO category_upgrade`);
    await db.run(sql`RELEASE category_upgrade`);
    throw e;
  }
}

export interface CategoryUpgradeResult {
  /** True when the one-time steps ran on this call. */
  upgraded: boolean;
  renamed: string[];
  merged: { from: string; to: string; txns: number }[];
}

export async function upgradeCategories(db: AppDb): Promise<CategoryUpgradeResult> {
  const result: CategoryUpgradeResult = { upgraded: false, renamed: [], merged: [] };
  await atomically(db, async () => {
    await syncBuiltIns(db);
    const version = Number((await getSetting(db, SETTING_KEYS.categorySetVersion)) ?? '0');
    if (version >= CATEGORY_SET_VERSION) return;

    const rows = await db.select().from(categories).all();
    const byId = new Map(rows.map((r) => [r.id, r]));

    for (const seed of DEFAULT_CATEGORIES) {
      const row = byId.get(seed.id);
      if (!row) continue;
      const patch: { name?: string; color?: string } = {};
      if (row.name !== seed.name && isLegacyName(seed, row.name)) {
        patch.name = seed.name;
        result.renamed.push(seed.id);
      }
      if (seed.legacyColor && row.color.toLowerCase() === seed.legacyColor.toLowerCase()) patch.color = seed.color;
      if (patch.name || patch.color) await db.update(categories).set(patch).where(eq(categories.id, seed.id));
    }

    const order = planCategoryOrder(
      rows.map((r) => ({ id: r.id, sortOrder: r.sortOrder })),
      version,
    );
    for (let i = 0; i < order.length; i++) {
      await db
        .update(categories)
        .set({ sortOrder: (i + 1) * 10 })
        .where(eq(categories.id, order[i]!));
    }

    for (const seed of DEFAULT_CATEGORIES) {
      if (!seed.mergedInto || !byId.has(seed.id) || !byId.has(seed.mergedInto)) continue;
      const txns = await mergeCategory(db, seed.id, seed.mergedInto);
      result.merged.push({ from: seed.id, to: seed.mergedInto, txns });
    }

    await setSetting(db, SETTING_KEYS.categorySetVersion, String(CATEGORY_SET_VERSION));
    result.upgraded = true;
  });
  return result;
}

function isLegacyName(seed: CategorySeed, name: string): boolean {
  const n = name.trim().toLowerCase();
  return (seed.legacyNames ?? []).some((l) => l.toLowerCase() === n);
}

/** Groups and built-in rules are not editable, so they always follow the shipped defaults. */
async function syncBuiltIns(db: AppDb): Promise<void> {
  for (const seed of DEFAULT_CATEGORIES) {
    await db.update(categories).set({ group: seed.group, isBuiltIn: true }).where(eq(categories.id, seed.id));
  }
  const shipped = SEED_RULES.flatMap((r) => r.patterns.map((p) => seedRuleId(r.categoryId, p)));
  await db
    .delete(categoryRules)
    .where(and(eq(categoryRules.createdBy, 'system'), notInArray(categoryRules.id, shipped)));
}

/**
 * Moves everything that points at `from` onto `to`, then hides `from`. Entries (deleted ones too, so an undo
 * lands in the right place), his rules, payee memory and the monthly limit (only if `to` has none yet).
 * Returns how many entries moved.
 */
async function mergeCategory(db: AppDb, from: string, to: string): Promise<number> {
  const counted = await db
    .select({ n: sql<number>`count(*)` })
    .from(transactions)
    .where(eq(transactions.categoryId, from))
    .get();
  const moved = Number(counted?.n ?? 0);
  if (moved > 0) await db.update(transactions).set({ categoryId: to }).where(eq(transactions.categoryId, from));
  await db
    .update(categoryRules)
    .set({ categoryId: to })
    .where(and(eq(categoryRules.categoryId, from), eq(categoryRules.createdBy, 'user')));
  await db.delete(categoryRules).where(and(eq(categoryRules.categoryId, from), eq(categoryRules.createdBy, 'system')));
  await db.update(merchants).set({ defaultCategoryId: to }).where(eq(merchants.defaultCategoryId, from));

  const fromRow = await db.select().from(categories).where(eq(categories.id, from)).get();
  if (fromRow?.monthlyLimit != null) {
    await db
      .update(categories)
      .set({ monthlyLimit: fromRow.monthlyLimit })
      .where(and(eq(categories.id, to), isNull(categories.monthlyLimit)));
  }
  await db.update(categories).set({ hidden: true, monthlyLimit: null }).where(eq(categories.id, from));

  // The learned model is encrypted: queue the merge; loadBayes() finishes it. Nothing learned yet: nothing to move.
  const model = await getSetting(db, SETTING_KEYS.bayes);
  if (model) {
    const pending = await getJson<[string, string][]>(db, SETTING_KEYS.categoryMergesPending, []);
    const list = Array.isArray(pending) ? pending : [];
    if (!list.some(([f, t]) => f === from && t === to)) list.push([from, to]);
    await setJson(db, SETTING_KEYS.categoryMergesPending, list);
  }
  return moved;
}

import { asc, eq } from 'drizzle-orm';

import type { Rule } from '../../core/categorise/categorise';
import { ulid } from '../../core/ids';
import { categories, categoryRules } from '../schema';
import type { AppDb } from '../types';

export type CategoryRow = typeof categories.$inferSelect;

export async function listCategories(db: AppDb, opts: { includeHidden?: boolean } = {}): Promise<CategoryRow[]> {
  const rows = await db.select().from(categories).orderBy(asc(categories.sortOrder)).all();
  return opts.includeHidden ? rows : rows.filter((c) => !c.hidden);
}

export async function listRules(db: AppDb): Promise<Rule[]> {
  const rows = await db.select().from(categoryRules).all();
  return rows.map((r) => ({ pattern: r.pattern, field: r.field, categoryId: r.categoryId, priority: r.priority, createdBy: r.createdBy }));
}

export async function addUserRule(db: AppDb, pattern: string, categoryId: string, field: Rule['field'] = 'any'): Promise<string> {
  const id = ulid();
  await db.insert(categoryRules).values({ id, pattern: pattern.trim().toLowerCase(), field, categoryId, priority: 10, createdBy: 'user' });
  return id;
}

export async function createCategory(db: AppDb, input: { name: string; emoji: string; color: string; group?: string }): Promise<string> {
  const id = `cat_u_${ulid()}`;
  await db.insert(categories).values({ id, name: input.name.trim(), emoji: input.emoji, color: input.color, group: input.group ?? 'Yours', isBuiltIn: false, sortOrder: 500 });
  return id;
}

export async function updateCategory(db: AppDb, id: string, patch: Partial<Pick<CategoryRow, 'name' | 'emoji' | 'color' | 'hidden' | 'monthlyLimit' | 'sortOrder'>>): Promise<void> {
  await db.update(categories).set(patch).where(eq(categories.id, id));
}

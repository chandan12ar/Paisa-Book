import { eq, inArray } from 'drizzle-orm';

import { ulid } from '../../core/ids';
import { blindIndex, encryptField, readField } from '../../security/fieldcrypt';
import { merchants } from '../schema';
import type { RepoCtx } from '../types';

export interface MerchantView {
  id: string;
  displayName: string;
  isPerson: boolean | null;
  defaultCategoryId: string | null;
  countAsSpend: boolean;
}

type Row = typeof merchants.$inferSelect;

function view(ctx: RepoCtx, r: Row): MerchantView {
  return {
    id: r.id,
    displayName: readField(ctx.keys.dataKey, 'merchants', 'displayName', r.id, r.displayName) ?? '',
    isPerson: r.isPerson,
    defaultCategoryId: r.defaultCategoryId,
    countAsSpend: r.countAsSpend,
  };
}

/** Merchant rows are looked up by a keyed hash of the normalised key, so names stay encrypted. */
export async function findOrCreateMerchant(
  ctx: RepoCtx,
  key: string,
  displayName: string,
  isPersonGuess: boolean | null,
): Promise<{ merchant: MerchantView; created: boolean }> {
  const keyIndex = blindIndex(ctx.keys.indexKey, key);
  const existing = await ctx.db.select().from(merchants).where(eq(merchants.keyIndex, keyIndex)).get();
  if (existing) return { merchant: view(ctx, existing), created: false };
  const id = ulid();
  await ctx.db.insert(merchants).values({
    id,
    keyIndex,
    displayName: encryptField(ctx.keys.dataKey, 'merchants', 'displayName', id, displayName),
    // A guess is only a hint for review; isPerson stays null until the user answers.
    isPerson: null,
  });
  void isPersonGuess;
  const row = await ctx.db.select().from(merchants).where(eq(merchants.id, id)).get();
  return { merchant: view(ctx, row!), created: true };
}

export async function getMerchant(ctx: RepoCtx, id: string): Promise<MerchantView | null> {
  const r = await ctx.db.select().from(merchants).where(eq(merchants.id, id)).get();
  return r ? view(ctx, r) : null;
}

export async function getMerchants(ctx: RepoCtx, ids: string[]): Promise<Map<string, MerchantView>> {
  const out = new Map<string, MerchantView>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 400) {
    const rows = await ctx.db
      .select()
      .from(merchants)
      .where(inArray(merchants.id, unique.slice(i, i + 400)))
      .all();
    for (const r of rows) out.set(r.id, view(ctx, r));
  }
  return out;
}

export async function listMerchants(ctx: RepoCtx): Promise<MerchantView[]> {
  const rows = await ctx.db.select().from(merchants).all();
  return rows.map((r) => view(ctx, r));
}

export async function setMerchantCategory(ctx: RepoCtx, id: string, categoryId: string | null): Promise<void> {
  await ctx.db.update(merchants).set({ defaultCategoryId: categoryId }).where(eq(merchants.id, id));
}

export async function setMerchantPerson(ctx: RepoCtx, id: string, isPerson: boolean): Promise<void> {
  await ctx.db.update(merchants).set({ isPerson }).where(eq(merchants.id, id));
}

export async function renameMerchant(ctx: RepoCtx, id: string, name: string): Promise<void> {
  await ctx.db
    .update(merchants)
    .set({ displayName: encryptField(ctx.keys.dataKey, 'merchants', 'displayName', id, name.trim()) })
    .where(eq(merchants.id, id));
}

import { and, asc, eq } from 'drizzle-orm';

import { accountLabel } from '../../core/banks';
import { ulid } from '../../core/ids';
import { encryptField, readField } from '../../security/fieldcrypt';
import { accounts } from '../schema';
import type { RepoCtx } from '../types';

export type AccountType = 'savings' | 'current' | 'credit_card' | 'wallet' | 'cash';

export interface AccountView {
  id: string;
  name: string;
  label: string;
  bank: string;
  last4: string | null;
  type: AccountType;
  isOwn: boolean;
  lastBalance: number | null;
  lastBalanceAt: string | null;
  color: string | null;
  archived: boolean;
  pending: boolean;
  sortOrder: number;
}

export interface AccountInput {
  name: string;
  bank: string;
  last4?: string | null;
  type: AccountType;
  isOwn?: boolean;
  color?: string | null;
}

type Row = typeof accounts.$inferSelect;

function view(ctx: RepoCtx, r: Row): AccountView {
  const name = readField(ctx.keys.dataKey, 'accounts', 'name', r.id, r.name) ?? '';
  return {
    id: r.id,
    name,
    label: accountLabel(r.bank, r.last4, name),
    bank: r.bank,
    last4: r.last4,
    type: r.type,
    isOwn: r.isOwn,
    lastBalance: r.lastBalance,
    lastBalanceAt: r.lastBalanceAt,
    color: r.color,
    archived: r.archived,
    pending: r.pending,
    sortOrder: r.sortOrder,
  };
}

function cleanLast4(v: string | null | undefined): string | null {
  const d = (v ?? '').replace(/\D/g, '');
  return d ? d.slice(-4).padStart(4, '0') : null;
}

export async function listAccounts(ctx: RepoCtx, opts: { includeArchived?: boolean } = {}): Promise<AccountView[]> {
  const rows = await ctx.db
    .select()
    .from(accounts)
    .where(opts.includeArchived ? undefined : eq(accounts.archived, false))
    .orderBy(asc(accounts.sortOrder), asc(accounts.createdAt))
    .all();
  return rows.map((r) => view(ctx, r));
}

export async function getAccount(ctx: RepoCtx, id: string): Promise<AccountView | null> {
  const r = await ctx.db.select().from(accounts).where(eq(accounts.id, id)).get();
  return r ? view(ctx, r) : null;
}

export async function createAccount(
  ctx: RepoCtx,
  input: AccountInput,
  opts: { pending?: boolean } = {},
): Promise<string> {
  const id = ulid();
  const name = input.name.trim() || accountLabel(input.bank, input.last4 ?? null);
  await ctx.db.insert(accounts).values({
    id,
    name: encryptField(ctx.keys.dataKey, 'accounts', 'name', id, name),
    bank: input.bank,
    last4: cleanLast4(input.last4),
    type: input.type,
    isOwn: input.isOwn ?? true,
    color: input.color ?? null,
    pending: opts.pending ?? false,
  });
  return id;
}

/** Account first seen in a bank message: named "ICICI ••4321" and flagged so the user can confirm it. */
export async function createPendingAccount(
  ctx: RepoCtx,
  last4: string,
  bank: string,
  type: AccountType,
): Promise<string> {
  return createAccount(ctx, { name: accountLabel(bank, last4), bank, last4, type }, { pending: true });
}

export async function updateAccount(
  ctx: RepoCtx,
  id: string,
  patch: Partial<AccountInput> & { pending?: boolean; sortOrder?: number },
): Promise<void> {
  const set: Partial<Row> = { updatedAt: new Date().toISOString() };
  if (patch.name != null) set.name = encryptField(ctx.keys.dataKey, 'accounts', 'name', id, patch.name.trim());
  if (patch.bank != null) set.bank = patch.bank;
  if (patch.last4 !== undefined) set.last4 = cleanLast4(patch.last4);
  if (patch.type != null) set.type = patch.type;
  if (patch.isOwn != null) set.isOwn = patch.isOwn;
  if (patch.color !== undefined) set.color = patch.color;
  if (patch.pending != null) set.pending = patch.pending;
  if (patch.sortOrder != null) set.sortOrder = patch.sortOrder;
  await ctx.db.update(accounts).set(set).where(eq(accounts.id, id));
}

export async function archiveAccount(ctx: RepoCtx, id: string, archived = true): Promise<void> {
  await ctx.db.update(accounts).set({ archived, updatedAt: new Date().toISOString() }).where(eq(accounts.id, id));
}

/** Store the newest known balance; an older message never overwrites a newer balance. */
export async function setBalance(ctx: RepoCtx, id: string, paise: number, at: string): Promise<boolean> {
  const r = await ctx.db
    .select({ at: accounts.lastBalanceAt })
    .from(accounts)
    .where(and(eq(accounts.id, id)))
    .get();
  if (!r) return false;
  if (r.at && r.at > at) return false;
  await ctx.db.update(accounts).set({ lastBalance: paise, lastBalanceAt: at }).where(eq(accounts.id, id));
  return true;
}

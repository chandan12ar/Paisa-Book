/** Obligations (EMIs, bills, subscriptions…) and their instalments (CLAUDE.md §10). */
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';

import type { ISODate } from '../../core/dates';
import type { InstalmentCore, InstalmentStatus, ObligationCore } from '../../core/emi/types';
import { ulid } from '../../core/ids';
import { encryptField, encryptNullable, readField } from '../../security/fieldcrypt';
import { alertsLog, instalments, obligations } from '../schema';
import type { RepoCtx } from '../types';

export interface ObligationView extends ObligationCore {
  notes: string | null;
  createdAt: string;
}

export type ObligationInput = Omit<ObligationCore, 'id' | 'active'> & { notes?: string | null; active?: boolean };

const parseList = <T>(s: string, fallback: T[]): T[] => {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? (v as T[]) : fallback;
  } catch {
    return fallback;
  }
};

function toView(ctx: RepoCtx, r: typeof obligations.$inferSelect): ObligationView {
  return {
    id: r.id,
    type: r.type,
    name: r.name,
    lender: readField(ctx.keys.dataKey, 'obligations', 'lender', r.id, r.lender),
    amount: r.amount,
    dueDay: r.dueDay,
    debitAccountId: r.debitAccountId,
    mandate: r.mandate,
    startDate: r.startDate,
    endDate: r.endDate,
    totalInstalments: r.totalInstalments,
    principal: r.principal,
    ratePct: r.ratePct,
    matchKeywords: parseList<string>(
      readField(ctx.keys.dataKey, 'obligations', 'matchKeywords', r.id, r.matchKeywords) ?? '[]',
      [],
    ),
    remindDays: parseList<number>(r.remindDays, [3, 1, 0]),
    graceDays: r.graceDays,
    active: r.active,
    notes: readField(ctx.keys.dataKey, 'obligations', 'notes', r.id, r.notes),
    createdAt: r.createdAt,
  };
}

export function validateObligation(i: ObligationInput): string | null {
  if (!i.name.trim()) return 'Give it a name.';
  if (i.type !== 'credit_card' && (i.amount == null || !Number.isInteger(i.amount) || i.amount <= 0))
    return 'Enter the monthly amount.';
  if (!Number.isInteger(i.dueDay) || i.dueDay < 1 || i.dueDay > 31) return 'Due day must be 1 to 31.';
  if (
    i.totalInstalments != null &&
    (!Number.isInteger(i.totalInstalments) || i.totalInstalments < 1 || i.totalInstalments > 600)
  )
    return 'Number of EMIs must be 1 to 600.';
  if (i.endDate && i.endDate < i.startDate) return 'End is before start.';
  if (i.ratePct != null && (i.ratePct < 0 || i.ratePct > 6000)) return 'Interest rate looks wrong.';
  return null;
}

export async function createObligation(ctx: RepoCtx, i: ObligationInput): Promise<string> {
  const err = validateObligation(i);
  if (err) throw new Error(err);
  const id = ulid();
  await ctx.db.insert(obligations).values({
    id,
    type: i.type,
    name: i.name.trim(),
    lender: encryptNullable(ctx.keys.dataKey, 'obligations', 'lender', id, i.lender?.trim() || null),
    amount: i.amount,
    dueDay: i.dueDay,
    debitAccountId: i.debitAccountId,
    mandate: i.mandate,
    startDate: i.startDate,
    endDate: i.endDate,
    totalInstalments: i.totalInstalments,
    principal: i.principal,
    ratePct: i.ratePct,
    matchKeywords: encryptField(ctx.keys.dataKey, 'obligations', 'matchKeywords', id, JSON.stringify(i.matchKeywords)),
    remindDays: JSON.stringify(i.remindDays),
    graceDays: i.graceDays,
    active: i.active ?? true,
    notes: encryptNullable(ctx.keys.dataKey, 'obligations', 'notes', id, i.notes?.trim() || null),
  });
  return id;
}

export async function updateObligation(ctx: RepoCtx, id: string, i: ObligationInput): Promise<void> {
  const err = validateObligation(i);
  if (err) throw new Error(err);
  await ctx.db
    .update(obligations)
    .set({
      type: i.type,
      name: i.name.trim(),
      lender: encryptNullable(ctx.keys.dataKey, 'obligations', 'lender', id, i.lender?.trim() || null),
      amount: i.amount,
      dueDay: i.dueDay,
      debitAccountId: i.debitAccountId,
      mandate: i.mandate,
      startDate: i.startDate,
      endDate: i.endDate,
      totalInstalments: i.totalInstalments,
      principal: i.principal,
      ratePct: i.ratePct,
      matchKeywords: encryptField(
        ctx.keys.dataKey,
        'obligations',
        'matchKeywords',
        id,
        JSON.stringify(i.matchKeywords),
      ),
      remindDays: JSON.stringify(i.remindDays),
      graceDays: i.graceDays,
      notes: encryptNullable(ctx.keys.dataKey, 'obligations', 'notes', id, i.notes?.trim() || null),
    })
    .where(eq(obligations.id, id));
}

export async function setObligationActive(ctx: RepoCtx, id: string, active: boolean): Promise<void> {
  await ctx.db.update(obligations).set({ active }).where(eq(obligations.id, id));
}

export async function getObligation(ctx: RepoCtx, id: string): Promise<ObligationView | null> {
  const r = await ctx.db.select().from(obligations).where(eq(obligations.id, id)).get();
  return r ? toView(ctx, r) : null;
}

export async function listObligations(
  ctx: RepoCtx,
  opts: { includeInactive?: boolean } = {},
): Promise<ObligationView[]> {
  const rows = await ctx.db.select().from(obligations).orderBy(asc(obligations.dueDay)).all();
  return rows.filter((r) => opts.includeInactive || r.active).map((r) => toView(ctx, r));
}

/** Deletes the obligation and its schedule. Matched transactions stay, unlinked (kept as spend). */
/**
 * After an edit (due day, amount, end date), drop the future instalments nobody has paid yet so
 * refreshSchedules rebuilds them from the new terms. Paid, missed and skipped history stays.
 */
export async function resetFutureInstalments(ctx: RepoCtx, obligationId: string, today: string): Promise<void> {
  await ctx.db
    .delete(instalments)
    .where(
      and(
        eq(instalments.obligationId, obligationId),
        gte(instalments.dueDate, today),
        inArray(instalments.status, ['upcoming', 'due']),
        eq(instalments.paidTxnIds, '[]'),
      ),
    );
}

export async function deleteObligation(ctx: RepoCtx, id: string): Promise<string[]> {
  const insts = await ctx.db
    .select({ id: instalments.id })
    .from(instalments)
    .where(eq(instalments.obligationId, id))
    .all();
  await ctx.db.delete(instalments).where(eq(instalments.obligationId, id));
  await ctx.db.delete(obligations).where(eq(obligations.id, id));
  return insts.map((x) => x.id);
}

// ---- instalments ----

function toInst(
  r: typeof instalments.$inferSelect,
): InstalmentCore & { note: string | null; resolvedAt: string | null } {
  return {
    id: r.id,
    obligationId: r.obligationId,
    dueDate: r.dueDate,
    amount: r.amount,
    status: r.status,
    paidTxnIds: parseList<string>(r.paidTxnIds, []),
    note: r.note,
    resolvedAt: r.resolvedAt,
  };
}
export type InstalmentView = ReturnType<typeof toInst>;

export async function listInstalments(
  ctx: RepoCtx,
  f: { obligationIds?: string[]; from?: ISODate; to?: ISODate; statuses?: InstalmentStatus[] } = {},
): Promise<InstalmentView[]> {
  const where = [];
  if (f.obligationIds)
    where.push(inArray(instalments.obligationId, f.obligationIds.length ? f.obligationIds : ['__none__']));
  if (f.from) where.push(gte(instalments.dueDate, f.from));
  if (f.to) where.push(lte(instalments.dueDate, f.to));
  if (f.statuses) where.push(inArray(instalments.status, f.statuses));
  const rows = await ctx.db
    .select()
    .from(instalments)
    .where(where.length ? and(...where) : undefined)
    .orderBy(asc(instalments.dueDate))
    .all();
  return rows.map(toInst);
}

export async function getInstalment(ctx: RepoCtx, id: string): Promise<InstalmentView | null> {
  const r = await ctx.db.select().from(instalments).where(eq(instalments.id, id)).get();
  return r ? toInst(r) : null;
}

export async function insertInstalments(
  ctx: RepoCtx,
  obligationId: string,
  rows: { dueDate: ISODate; amount: number | null }[],
): Promise<number> {
  for (const r of rows) {
    await ctx.db
      .insert(instalments)
      .values({ id: ulid(), obligationId, dueDate: r.dueDate, amount: r.amount })
      .onConflictDoNothing();
  }
  return rows.length;
}

export async function updateInstalment(
  ctx: RepoCtx,
  id: string,
  patch: Partial<{
    status: InstalmentStatus;
    paidTxnIds: string[];
    amount: number | null;
    note: string | null;
    resolvedAt: string | null;
  }>,
): Promise<void> {
  const set: Partial<typeof instalments.$inferInsert> = {};
  if (patch.status) set.status = patch.status;
  if (patch.paidTxnIds) set.paidTxnIds = JSON.stringify(patch.paidTxnIds);
  if (patch.amount !== undefined) set.amount = patch.amount;
  if (patch.note !== undefined) set.note = patch.note;
  if (patch.resolvedAt !== undefined) set.resolvedAt = patch.resolvedAt;
  await ctx.db.update(instalments).set(set).where(eq(instalments.id, id));
}

// ---- alerts log (prevents repeats) ----

export async function alertFired(ctx: RepoCtx, type: string, refId: string): Promise<boolean> {
  const r = await ctx.db
    .select({ id: alertsLog.id })
    .from(alertsLog)
    .where(and(eq(alertsLog.type, type), eq(alertsLog.refId, refId)))
    .get();
  return !!r;
}

export async function logAlert(
  ctx: RepoCtx,
  type: string,
  refId: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  await ctx.db
    .insert(alertsLog)
    .values({ id: ulid(), type, refId, firedAt: new Date().toISOString(), payload: JSON.stringify(payload) });
}

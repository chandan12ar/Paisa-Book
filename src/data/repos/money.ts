/** Lent/borrowed, savings goals, income sources and budgets (CLAUDE.md §11 "Money"). */
import { asc, desc, eq, isNotNull } from 'drizzle-orm';

import { ulid } from '../../core/ids';
import { encryptField, encryptNullable, readField } from '../../security/fieldcrypt';
import { budgets, goalPayments, goals, incomeSources, lendPayments, lends } from '../schema';
import { todayIST } from '../../core/dates';
import { getSetting, setSetting, SETTING_KEYS } from './settings';
import type { RepoCtx } from '../types';

export interface LendView {
  id: string;
  person: string;
  direction: 'out' | 'in';
  amount: number;
  date: string;
  dueDate: string | null;
  note: string | null;
  settledAt: string | null;
  repaid: number;
  payments: { id: string; amount: number; date: string }[];
}

export async function addLend(
  ctx: RepoCtx,
  input: {
    person: string;
    direction: 'out' | 'in';
    amount: number;
    date: string;
    dueDate?: string | null;
    note?: string | null;
    legacyId?: string | null;
  },
): Promise<string> {
  if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error('Amount must be positive');
  const id = ulid();
  await ctx.db.insert(lends).values({
    id,
    person: encryptField(ctx.keys.dataKey, 'lends', 'person', id, input.person.trim()),
    direction: input.direction,
    amount: input.amount,
    date: input.date,
    dueDate: input.dueDate ?? null,
    note: encryptNullable(ctx.keys.dataKey, 'lends', 'note', id, input.note?.trim() || null),
    legacyId: input.legacyId ?? null,
  });
  return id;
}

export async function addLendPayment(ctx: RepoCtx, lendId: string, amount: number, date: string): Promise<void> {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Amount must be positive');
  await ctx.db.insert(lendPayments).values({ id: ulid(), lendId, amount, date });
  const all = await listLends(ctx);
  const l = all.find((x) => x.id === lendId);
  if (l && l.repaid >= l.amount && !l.settledAt)
    await ctx.db.update(lends).set({ settledAt: date }).where(eq(lends.id, lendId));
}

export async function settleLend(ctx: RepoCtx, id: string, settled: boolean, date: string): Promise<void> {
  await ctx.db
    .update(lends)
    .set({ settledAt: settled ? date : null })
    .where(eq(lends.id, id));
}

export async function deleteLend(ctx: RepoCtx, id: string): Promise<void> {
  await ctx.db.delete(lendPayments).where(eq(lendPayments.lendId, id));
  await ctx.db.delete(lends).where(eq(lends.id, id));
}

export async function listLends(ctx: RepoCtx): Promise<LendView[]> {
  const rows = await ctx.db.select().from(lends).orderBy(desc(lends.date)).all();
  const pays = await ctx.db.select().from(lendPayments).orderBy(asc(lendPayments.date)).all();
  return rows.map((r) => {
    const p = pays.filter((x) => x.lendId === r.id).map((x) => ({ id: x.id, amount: x.amount, date: x.date }));
    return {
      id: r.id,
      person: readField(ctx.keys.dataKey, 'lends', 'person', r.id, r.person) ?? '',
      direction: r.direction,
      amount: r.amount,
      date: r.date,
      dueDate: r.dueDate,
      note: readField(ctx.keys.dataKey, 'lends', 'note', r.id, r.note),
      settledAt: r.settledAt,
      repaid: p.reduce((s, x) => s + x.amount, 0),
      payments: p,
    };
  });
}

export async function lendLegacyIds(ctx: RepoCtx): Promise<Set<string>> {
  const rows = await ctx.db.select({ l: lends.legacyId }).from(lends).where(isNotNull(lends.legacyId)).all();
  return new Set(rows.map((r) => r.l!));
}

export interface GoalView {
  id: string;
  name: string;
  target: number;
  dueDate: string | null;
  archived: boolean;
  saved: number;
  payments: { id: string; amount: number; date: string }[];
}

export async function addGoal(
  ctx: RepoCtx,
  input: { name: string; target: number; dueDate?: string | null; legacyId?: string | null },
): Promise<string> {
  const id = ulid();
  await ctx.db
    .insert(goals)
    .values({
      id,
      name: input.name.trim(),
      target: input.target,
      dueDate: input.dueDate ?? null,
      legacyId: input.legacyId ?? null,
    });
  return id;
}

export async function addGoalPayment(ctx: RepoCtx, goalId: string, amount: number, date: string): Promise<void> {
  if (!Number.isInteger(amount) || amount === 0) throw new Error('Amount must not be zero');
  await ctx.db.insert(goalPayments).values({ id: ulid(), goalId, amount, date });
}

export async function listGoals(ctx: RepoCtx): Promise<GoalView[]> {
  const rows = await ctx.db.select().from(goals).all();
  const pays = await ctx.db.select().from(goalPayments).orderBy(asc(goalPayments.date)).all();
  return rows.map((r) => {
    const p = pays.filter((x) => x.goalId === r.id).map((x) => ({ id: x.id, amount: x.amount, date: x.date }));
    // v15 behaviour: the balance is derived from the payment history, never stored.
    return {
      id: r.id,
      name: r.name,
      target: r.target,
      dueDate: r.dueDate,
      archived: r.archived,
      saved: p.reduce((s, x) => s + x.amount, 0),
      payments: p,
    };
  });
}

export async function goalLegacyIds(ctx: RepoCtx): Promise<Set<string>> {
  const rows = await ctx.db.select({ l: goals.legacyId }).from(goals).where(isNotNull(goals.legacyId)).all();
  return new Set(rows.map((r) => r.l!));
}

export async function listIncomeSources(ctx: RepoCtx) {
  return ctx.db.select().from(incomeSources).all();
}

export async function addIncomeSource(
  ctx: RepoCtx,
  input: { name: string; expectedDay: number | null; amount: number | null; accountId?: string | null },
): Promise<string> {
  const id = ulid();
  await ctx.db
    .insert(incomeSources)
    .values({
      id,
      name: input.name.trim(),
      expectedDay: input.expectedDay,
      amount: input.amount,
      accountId: input.accountId ?? null,
    });
  return id;
}

export async function deleteIncomeSource(ctx: RepoCtx, id: string): Promise<void> {
  await ctx.db.delete(incomeSources).where(eq(incomeSources.id, id));
}

export async function listBudgets(ctx: RepoCtx) {
  return ctx.db.select().from(budgets).all();
}

export async function setBudget(ctx: RepoCtx, month: string, amount: number, rollover: boolean): Promise<void> {
  const id = `budget_${month}`;
  await ctx.db
    .insert(budgets)
    .values({ id, month, amount, rollover })
    .onConflictDoUpdate({ target: budgets.id, set: { amount, rollover } });
  if (month === 'default') {
    // Carry-over only counts months from when it was turned on, not history imported before that.
    const since = await getSetting(ctx.db, SETTING_KEYS.rolloverSince);
    if (rollover && !since) await setSetting(ctx.db, SETTING_KEYS.rolloverSince, todayIST().slice(0, 7));
    if (!rollover && since) await setSetting(ctx.db, SETTING_KEYS.rolloverSince, '');
  }
}

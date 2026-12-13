import { and, desc, eq, gte, inArray, isNotNull, isNull, lte, type SQL } from 'drizzle-orm';

import { ulid } from '../../core/ids';
import type { LedgerRow } from '../../core/ingest/match';
import type { ForWhom } from '../../core/quicktag/for-whom';
import { encryptNullable, readField } from '../../security/fieldcrypt';
import { transactions, type Transaction } from '../schema';
import type { RepoCtx } from '../types';
import { getMerchants } from './merchants';

export type TxnKind = Transaction['kind'];
export type PayMethod = Transaction['payMethod'];
export type TxnSource = Transaction['source'];
export type ReviewStatus = Transaction['reviewStatus'];

export interface TxnInput {
  date: string;
  time?: string | null;
  amount: number;
  direction: 'debit' | 'credit';
  kind: TxnKind;
  accountId?: string | null;
  merchantId?: string | null;
  categoryId?: string | null;
  payMethod?: PayMethod;
  note?: string | null;
  merchantRaw?: string | null;
  tags?: string[];
  splitGroupId?: string | null;
  source: TxnSource;
  rawHash?: string | null;
  reference?: string | null;
  linkedTxnId?: string | null;
  emiInstalmentId?: string | null;
  confidence?: number;
  reviewStatus?: ReviewStatus;
  excludedFromSpend?: boolean;
  legacyId?: string | null;
  forWhom?: ForWhom | null;
  taggedAt?: string | null;
  /** Skipped on the Quick tag sheet (not asked again; a late Shortcut answer still applies). */
  quickTagSkippedAt?: string | null;
}

export interface TxnView {
  id: string;
  date: string;
  time: string | null;
  amount: number;
  direction: 'debit' | 'credit';
  kind: TxnKind;
  accountId: string | null;
  merchantId: string | null;
  merchantName: string | null;
  isPerson: boolean | null;
  categoryId: string | null;
  payMethod: PayMethod;
  note: string | null;
  merchantRaw: string | null;
  tags: string[];
  splitGroupId: string | null;
  source: TxnSource;
  reference: string | null;
  linkedTxnId: string | null;
  emiInstalmentId: string | null;
  confidence: number;
  reviewStatus: ReviewStatus;
  excludedFromSpend: boolean;
  forWhom: ForWhom | null;
  taggedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

/** Kinds that never count as spending (money only moved). */
export const NON_SPEND_KINDS: TxnKind[] = ['transfer', 'card_payment', 'ignored', 'lend_out', 'lend_in'];

/**
 * EMI debits live in the EMIs tab and cash-flow, not in category spending, unless the user turns on
 * "Count EMIs as spending" (CLAUDE.md §6). Loaded at startup and changed from the Money screen.
 */
export const spendPolicy = { countEmis: false };

export function countsAsSpend(t: Pick<TxnView, 'direction' | 'kind' | 'excludedFromSpend' | 'deletedAt'>): boolean {
  if (t.direction !== 'debit' || t.excludedFromSpend || t.deletedAt || NON_SPEND_KINDS.includes(t.kind)) return false;
  return t.kind !== 'emi' || spendPolicy.countEmis;
}

function enc(ctx: RepoCtx, id: string, col: string, v: string | null | undefined): string | null {
  const s = v?.trim();
  return encryptNullable(ctx.keys.dataKey, 'transactions', col, id, s ? s : null);
}

function dec(ctx: RepoCtx, id: string, col: string, v: string | null): string | null {
  return readField(ctx.keys.dataKey, 'transactions', col, id, v);
}

function parseTags(raw: string): string[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function normaliseTags(tags: string[] | undefined): string[] {
  return [...new Set((tags ?? []).map((t) => t.replace(/^#/, '').trim().toLowerCase()).filter(Boolean))];
}

export async function insertTxn(ctx: RepoCtx, input: TxnInput, id: string = ulid()): Promise<string> {
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new Error('Amount must be a positive whole number of paise');
  await ctx.db.insert(transactions).values({
    id,
    date: input.date,
    time: input.time ?? null,
    amount: input.amount,
    direction: input.direction,
    kind: input.kind,
    accountId: input.accountId ?? null,
    merchantId: input.merchantId ?? null,
    categoryId: input.categoryId ?? null,
    payMethod: input.payMethod ?? 'other',
    note: enc(ctx, id, 'note', input.note),
    merchantRaw: enc(ctx, id, 'merchantRaw', input.merchantRaw),
    tags: JSON.stringify(normaliseTags(input.tags)),
    splitGroupId: input.splitGroupId ?? null,
    source: input.source,
    rawHash: input.rawHash ?? null,
    reference: enc(ctx, id, 'reference', input.reference),
    linkedTxnId: input.linkedTxnId ?? null,
    emiInstalmentId: input.emiInstalmentId ?? null,
    confidence: input.confidence ?? 100,
    reviewStatus: input.reviewStatus ?? 'confirmed',
    excludedFromSpend: input.excludedFromSpend ?? false,
    legacyId: input.legacyId ?? null,
    forWhom: input.forWhom ?? null,
    taggedAt: input.taggedAt ?? null,
    quickTagSkippedAt: input.quickTagSkippedAt ?? null,
  });
  return id;
}

export async function updateTxn(
  ctx: RepoCtx,
  id: string,
  patch: Partial<Omit<TxnInput, 'source' | 'rawHash' | 'legacyId'>>,
): Promise<void> {
  const set: Partial<Transaction> = { updatedAt: new Date().toISOString() };
  for (const k of [
    'date',
    'time',
    'amount',
    'direction',
    'kind',
    'accountId',
    'merchantId',
    'categoryId',
    'payMethod',
    'splitGroupId',
    'linkedTxnId',
    'emiInstalmentId',
    'confidence',
    'reviewStatus',
    'excludedFromSpend',
    'forWhom',
    'taggedAt',
    'quickTagSkippedAt',
  ] as const) {
    if (patch[k] !== undefined) (set as Record<string, unknown>)[k] = patch[k];
  }
  if (patch.amount !== undefined && (!Number.isInteger(patch.amount) || patch.amount <= 0))
    throw new Error('Amount must be a positive whole number of paise');
  if (patch.note !== undefined) set.note = enc(ctx, id, 'note', patch.note);
  if (patch.merchantRaw !== undefined) set.merchantRaw = enc(ctx, id, 'merchantRaw', patch.merchantRaw);
  if (patch.reference !== undefined) set.reference = enc(ctx, id, 'reference', patch.reference);
  if (patch.tags !== undefined) set.tags = JSON.stringify(normaliseTags(patch.tags));
  await ctx.db.update(transactions).set(set).where(eq(transactions.id, id));
}

/**
 * Refunds matched to a payment follow its "for whom", so a refund comes off the same person in the
 * "who it was for" figures. Call after the payment's "for whom" changes.
 */
export async function syncRefundsForWhom(ctx: RepoCtx, paymentId: string, forWhom: ForWhom | null): Promise<void> {
  await ctx.db
    .update(transactions)
    .set({ forWhom, updatedAt: new Date().toISOString() })
    .where(
      and(
        eq(transactions.linkedTxnId, paymentId),
        eq(transactions.kind, 'refund'),
        eq(transactions.direction, 'credit'),
        isNull(transactions.deletedAt),
      ),
    );
}

/** Soft delete; the UI offers Undo, which calls restoreTxn. */
export async function softDeleteTxn(ctx: RepoCtx, id: string): Promise<void> {
  await ctx.db.update(transactions).set({ deletedAt: new Date().toISOString() }).where(eq(transactions.id, id));
}

export async function restoreTxn(ctx: RepoCtx, id: string): Promise<void> {
  await ctx.db.update(transactions).set({ deletedAt: null }).where(eq(transactions.id, id));
}

async function toViews(ctx: RepoCtx, rows: Transaction[]): Promise<TxnView[]> {
  const merchants = await getMerchants(
    ctx,
    rows.map((r) => r.merchantId).filter((x): x is string => !!x),
  );
  return rows.map((r) => {
    const m = r.merchantId ? merchants.get(r.merchantId) : undefined;
    return {
      id: r.id,
      date: r.date,
      time: r.time,
      amount: r.amount,
      direction: r.direction,
      kind: r.kind,
      accountId: r.accountId,
      merchantId: r.merchantId,
      merchantName: m?.displayName ?? null,
      isPerson: m?.isPerson ?? null,
      categoryId: r.categoryId,
      payMethod: r.payMethod,
      note: dec(ctx, r.id, 'note', r.note),
      merchantRaw: dec(ctx, r.id, 'merchantRaw', r.merchantRaw),
      tags: parseTags(r.tags),
      splitGroupId: r.splitGroupId,
      source: r.source,
      reference: dec(ctx, r.id, 'reference', r.reference),
      linkedTxnId: r.linkedTxnId,
      emiInstalmentId: r.emiInstalmentId,
      confidence: r.confidence,
      reviewStatus: r.reviewStatus,
      excludedFromSpend: r.excludedFromSpend,
      forWhom: r.forWhom ?? null,
      taggedAt: r.taggedAt ?? null,
      deletedAt: r.deletedAt,
      createdAt: r.createdAt,
    };
  });
}

export async function getTxn(ctx: RepoCtx, id: string): Promise<TxnView | null> {
  const r = await ctx.db.select().from(transactions).where(eq(transactions.id, id)).get();
  return r ? (await toViews(ctx, [r]))[0]! : null;
}

export interface TxnFilter {
  from?: string;
  to?: string;
  accountId?: string;
  categoryId?: string;
  kinds?: TxnKind[];
  reviewStatus?: ReviewStatus;
  ids?: string[];
  includeDeleted?: boolean;
  limit?: number;
}

export async function listTxns(ctx: RepoCtx, f: TxnFilter = {}): Promise<TxnView[]> {
  const where: SQL[] = [];
  if (!f.includeDeleted) where.push(isNull(transactions.deletedAt));
  if (f.from) where.push(gte(transactions.date, f.from));
  if (f.to) where.push(lte(transactions.date, f.to));
  if (f.accountId) where.push(eq(transactions.accountId, f.accountId));
  if (f.categoryId) where.push(eq(transactions.categoryId, f.categoryId));
  if (f.kinds?.length) where.push(inArray(transactions.kind, f.kinds));
  if (f.reviewStatus) where.push(eq(transactions.reviewStatus, f.reviewStatus));
  if (f.ids) where.push(inArray(transactions.id, f.ids.length ? f.ids : ['-']));
  let q = ctx.db
    .select()
    .from(transactions)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(transactions.date), desc(transactions.time), desc(transactions.createdAt))
    .$dynamic();
  if (f.limit) q = q.limit(f.limit);
  return toViews(ctx, await q.all());
}

export async function countNeedsReview(ctx: RepoCtx): Promise<number> {
  const rows = await ctx.db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.reviewStatus, 'needs_review'), isNull(transactions.deletedAt)))
    .all();
  return rows.length;
}

/** Ledger rows the matchers need (dedupe, transfers, refunds), newest first. */
export async function recentLedger(ctx: RepoCtx, since: string): Promise<LedgerRow[]> {
  const rows = await ctx.db
    .select()
    .from(transactions)
    .where(and(gte(transactions.date, since), isNull(transactions.deletedAt)))
    .orderBy(desc(transactions.date), desc(transactions.time))
    .all();
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    time: r.time,
    amount: r.amount,
    direction: r.direction,
    kind: r.kind,
    accountId: r.accountId,
    merchantKey: null,
    reference: dec(ctx, r.id, 'reference', r.reference),
    linkedTxnId: r.linkedTxnId,
  }));
}

export async function txnHashes(ctx: RepoCtx): Promise<Set<string>> {
  const rows = await ctx.db
    .select({ h: transactions.rawHash })
    .from(transactions)
    .where(isNotNull(transactions.rawHash))
    .all();
  return new Set(rows.map((r) => r.h!));
}

export async function legacyIds(ctx: RepoCtx): Promise<Set<string>> {
  const rows = await ctx.db
    .select({ l: transactions.legacyId })
    .from(transactions)
    .where(isNotNull(transactions.legacyId))
    .all();
  return new Set(rows.map((r) => r.l!));
}

export interface SplitPart {
  amount: number;
  categoryId: string | null;
  note?: string | null;
}

/**
 * Split one transaction into parts that add up to its amount. The original row keeps the first part;
 * the others are new rows sharing a splitGroupId (so the bank message still maps to one group).
 */
export async function splitTxn(ctx: RepoCtx, id: string, parts: SplitPart[]): Promise<string[]> {
  const t = await getTxn(ctx, id);
  if (!t) throw new Error('Transaction not found');
  if (parts.length < 2) throw new Error('A split needs at least two parts');
  const total = parts.reduce((s, p) => s + p.amount, 0);
  if (total !== t.amount) throw new Error('Parts must add up to the full amount');
  if (parts.some((p) => !Number.isInteger(p.amount) || p.amount <= 0)) throw new Error('Every part needs an amount');
  const group = t.splitGroupId ?? ulid();
  const [first, ...rest] = parts;
  await updateTxn(ctx, id, {
    amount: first!.amount,
    categoryId: first!.categoryId,
    note: first!.note ?? t.note,
    splitGroupId: group,
  });
  const ids = [id];
  for (const p of rest) {
    ids.push(
      await insertTxn(ctx, {
        date: t.date,
        time: t.time,
        amount: p.amount,
        direction: t.direction,
        kind: t.kind,
        accountId: t.accountId,
        merchantId: t.merchantId,
        categoryId: p.categoryId,
        payMethod: t.payMethod,
        note: p.note ?? null,
        tags: t.tags,
        splitGroupId: group,
        source: 'manual',
        reviewStatus: 'confirmed',
        excludedFromSpend: t.excludedFromSpend,
      }),
    );
  }
  return ids;
}

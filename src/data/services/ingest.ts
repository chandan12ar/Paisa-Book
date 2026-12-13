/**
 * Applies pipeline decisions to the database (CLAUDE.md §8.6). One message → one transaction:
 * pending account, merchant upsert, categorise, insert or merge, transfer/refund links, balance, inbox log.
 * Errors on one message never stop the batch: it is logged as status "error" with a redacted reason.
 */
import { eq } from 'drizzle-orm';

import { AUTO_CONFIDENCE, categorise } from '../../core/categorise/categorise';
import { EMI_CATEGORY_ID, INCOME_CATEGORY_ID, PEOPLE_CATEGORY_ID } from '../../core/categorise/defaults';
import type { BayesModel } from '../../core/categorise/bayes';
import { addDays, todayIST } from '../../core/dates';
import { rawHash } from '../../core/hash';
import { isOtpMessage } from '../../core/ingest/classify';
import { runPipeline, type AccountDecision, type PipelineInput, type PipelineResult } from '../../core/ingest/pipeline';
import { redact } from '../../security/privacy';
import { transactions } from '../schema';
import { listAccounts, createPendingAccount, setBalance } from '../repos/accounts';
import { listRules } from '../repos/categories';
import { loadBayes } from '../repos/bayes-store';
import { clearInboxError, inboxHashes, logInbox } from '../repos/inbox';
import { findOrCreateMerchant } from '../repos/merchants';
import { getTxn, insertTxn, recentLedger, txnHashes, updateTxn } from '../repos/transactions';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';

export type IngestStatus = PipelineResult['status'] | 'merged' | 'error';

export interface IngestOutcome {
  status: IngestStatus;
  txnId?: string;
  needsReview?: boolean;
  notes: string[];
}

export interface IngestSummary {
  added: number;
  merged: number;
  needsReview: number;
  duplicates: number;
  ignored: number;
  unrecognised: number;
  errors: number;
  /** Failed messages that could not even be kept for a retry (the caller must not drop them). */
  unsaved: number;
  outcomes: IngestOutcome[];
  newTxnIds: string[];
}

/** Optional hook run inside the same transaction after a new transaction is stored (EMI matching). */
export type AfterInsertHook = (ctx: RepoCtx, txnId: string) => Promise<void>;

let afterInsertHooks: AfterInsertHook[] = [];
export function registerAfterInsert(hook: AfterInsertHook): () => void {
  afterInsertHooks.push(hook);
  return () => {
    afterInsertHooks = afterInsertHooks.filter((h) => h !== hook);
  };
}

async function resolveAccountId(ctx: RepoCtx, d: AccountDecision): Promise<string | null> {
  if (d.kind === 'existing') return d.id;
  if (d.kind === 'pending') return createPendingAccount(ctx, d.last4, d.bank, d.type);
  return null;
}

async function applyOne(
  ctx: RepoCtx,
  input: PipelineInput,
  seen: Set<string>,
  bayes: BayesModel,
): Promise<IngestOutcome> {
  const accounts = await listAccounts(ctx, { includeArchived: true });
  const recent = await recentLedger(ctx, addDays(todayIST(new Date(input.receivedAt)), -46));
  const r = runPipeline(input, {
    accounts: accounts.map((a) => ({ id: a.id, last4: a.last4, bank: a.bank, type: a.type, archived: a.archived })),
    recent,
    hashSeen: (h) => seen.has(h),
  });
  const base = { receivedAt: input.receivedAt, sender: input.sender ?? null, rawHash: r.rawHash, source: input.source };

  switch (r.status) {
    case 'duplicate':
      return { status: 'duplicate', notes: [] };
    case 'otp':
      // Never store an OTP's text; the hash only stops it being looked at twice.
      await logInbox(ctx, { ...base, status: 'ignored', reason: 'otp' });
      return { status: 'otp', notes: [] };
    case 'ignored':
      await logInbox(ctx, { ...base, status: 'ignored', reason: r.cls });
      return { status: 'ignored', notes: [] };
    case 'reminder':
      await logInbox(ctx, { ...base, status: 'ignored', reason: 'reminder' });
      return { status: 'reminder', notes: [] };
    case 'unrecognised':
      await logInbox(ctx, {
        ...base,
        text: input.text,
        status: 'unrecognised',
        reason: 'no amount or direction found',
      });
      return { status: 'unrecognised', notes: [] };
    case 'balance': {
      if (r.account.kind === 'existing') await setBalance(ctx, r.account.id, r.balancePaise, r.at);
      await logInbox(ctx, { ...base, status: 'ignored', reason: 'balance' });
      return { status: 'balance', notes: [] };
    }
    case 'transaction':
      break;
  }

  const d = r.draft;
  const accountId = await resolveAccountId(ctx, r.account);

  let merchantId: string | null = null;
  let merchantDefault: string | null = null;
  let isPerson: boolean | null = null;
  let newMerchant = false;
  if (d.merchantKey && d.merchantName) {
    const { merchant, created } = await findOrCreateMerchant(ctx, d.merchantKey, d.merchantName, d.isPersonGuess);
    merchantId = merchant.id;
    merchantDefault = merchant.defaultCategoryId;
    isPerson = merchant.isPerson ?? d.isPersonGuess;
    newMerchant = created;
  }

  if (r.mergeWithId) {
    // Same money movement seen again (bank SMS + PhonePe, or re-paste): fill gaps, keep one row.
    const existing = await getTxn(ctx, r.mergeWithId);
    if (existing) {
      await updateTxn(ctx, existing.id, {
        accountId: existing.accountId ?? accountId,
        merchantId: existing.merchantId ?? merchantId,
        time: existing.time ?? d.time,
        reference: existing.reference ?? d.reference,
        merchantRaw: existing.merchantRaw ?? d.merchantRaw,
      });
      if (r.balance && accountId) await setBalance(ctx, accountId, r.balance.paise, r.balance.at);
      await logInbox(ctx, { ...base, status: 'parsed', reason: 'merged', txnId: existing.id });
      return { status: 'merged', txnId: existing.id, notes: ['Merged with an entry you already had'] };
    }
  }

  let categoryId: string | null;
  let confidence: number;
  if (d.kind === 'income') {
    categoryId = INCOME_CATEGORY_ID;
    confidence = r.salaryLike ? 90 : 70;
  } else if (d.kind === 'transfer' || d.kind === 'card_payment') {
    categoryId = null;
    confidence = 90;
  } else if (d.kind === 'refund' && r.refundOfId) {
    const orig = await getTxn(ctx, r.refundOfId);
    categoryId = orig?.categoryId ?? null;
    confidence = 90;
  } else {
    const rules = await listRules(ctx.db);
    const g = categorise(
      {
        merchant: d.merchantName ?? d.merchantRaw,
        vpa: d.vpa,
        note: null,
        amount: d.amount,
        date: d.date,
        time: d.time,
        isPerson,
      },
      { rules, merchantDefault, bayes, peopleCategoryId: PEOPLE_CATEGORY_ID },
    );
    categoryId = g.categoryId;
    confidence = g.confidence;
    if (d.payMethod === 'nach' && categoryId === 'cat_other') {
      categoryId = EMI_CATEGORY_ID;
      confidence = 60;
    }
  }

  const notes = [...r.notes];
  const needsReview =
    confidence < AUTO_CONFIDENCE ||
    r.account.kind === 'pending' ||
    r.possibleDuplicateOfId != null ||
    (d.kind === 'refund' && !r.refundOfId) ||
    (newMerchant && d.isPersonGuess === true);

  const id = await insertTxn(ctx, {
    date: d.date,
    time: d.time,
    amount: d.amount,
    direction: d.direction,
    kind: d.kind,
    accountId,
    merchantId,
    categoryId,
    payMethod: d.payMethod,
    merchantRaw: d.merchantRaw,
    source: d.source,
    rawHash: r.rawHash,
    reference: d.reference,
    linkedTxnId: r.transferWithId ?? r.refundOfId ?? null,
    confidence,
    reviewStatus: needsReview ? 'needs_review' : 'auto',
    excludedFromSpend: d.kind === 'transfer' || d.kind === 'card_payment',
  });

  if (r.transferWithId) {
    await ctx.db
      .update(transactions)
      .set({ kind: 'transfer', linkedTxnId: id, excludedFromSpend: true, categoryId: null })
      .where(eq(transactions.id, r.transferWithId));
  }
  if (r.balance && accountId) await setBalance(ctx, accountId, r.balance.paise, r.balance.at);
  await logInbox(ctx, { ...base, status: 'parsed', txnId: id });
  for (const hook of afterInsertHooks) await hook(ctx, id);

  const after = await getTxn(ctx, id);
  return { status: 'transaction', txnId: id, needsReview: after?.reviewStatus === 'needs_review', notes };
}

/** Ingest a batch (paste, file or relay pull). Every message is its own transaction. */
export async function ingestMessages(ctx: RepoCtx, inputs: PipelineInput[]): Promise<IngestSummary> {
  const seen = new Set<string>([...(await inboxHashes(ctx)), ...(await txnHashes(ctx))]);
  const { model: bayes } = await loadBayes(ctx);
  const s: IngestSummary = {
    added: 0,
    merged: 0,
    needsReview: 0,
    duplicates: 0,
    ignored: 0,
    unrecognised: 0,
    errors: 0,
    unsaved: 0,
    outcomes: [],
    newTxnIds: [],
  };
  for (const input of inputs) {
    let o: IngestOutcome;
    const hash = rawHash(input.text);
    try {
      o = await withTransaction(ctx, async () => {
        // A message that failed before is kept as an 'error' row; clear it so this attempt can log normally.
        await clearInboxError(ctx, hash);
        return applyOne(ctx, input, seen, bayes);
      });
    } catch (e) {
      // Keep the (encrypted) text so the message can be retried from the Inbox. OTPs are never kept.
      try {
        await logInbox(ctx, {
          receivedAt: input.receivedAt,
          sender: input.sender ?? null,
          text: isOtpMessage(input.text) ? null : input.text,
          rawHash: hash,
          source: input.source,
          status: 'error',
          reason: redact(String(e)).slice(0, 200),
        });
      } catch {
        s.unsaved++;
      }
      o = { status: 'error', notes: [] };
      s.outcomes.push(o);
      s.errors++;
      continue; // not added to `seen`: a retry in the same batch or later must not read as a duplicate
    }
    seen.add(rawHash(input.text));
    s.outcomes.push(o);
    if (o.status === 'transaction') {
      s.added++;
      if (o.txnId) s.newTxnIds.push(o.txnId);
      if (o.needsReview) s.needsReview++;
    } else if (o.status === 'merged') s.merged++;
    else if (o.status === 'duplicate') s.duplicates++;
    else if (o.status === 'unrecognised') s.unrecognised++;
    else s.ignored++;
  }
  return s;
}

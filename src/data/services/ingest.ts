/**
 * Applies pipeline decisions to the database (CLAUDE.md §8.6). One message → one transaction:
 * pending account, merchant upsert, categorise, insert or merge, transfer/refund links, balance, inbox log.
 * Errors on one message never stop the batch: it is logged as status "error" with a redacted reason.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';

import { AUTO_CONFIDENCE, categorise } from '../../core/categorise/categorise';
import { EMI_CATEGORY_ID, INCOME_CATEGORY_ID, PEOPLE_CATEGORY_ID } from '../../core/categorise/defaults';
import type { BayesModel } from '../../core/categorise/bayes';
import { addDays, todayIST } from '../../core/dates';
import { rawHash } from '../../core/hash';
import { isOtpMessage } from '../../core/ingest/classify';
import {
  runPipeline,
  type AccountDecision,
  type PipelineInput,
  type PipelineResult,
  type Source,
} from '../../core/ingest/pipeline';
import { alignCategoryFor, resolveCategory } from '../../core/quicktag/for-whom';
import type { CaptureTags } from '../../core/quicktag/tags';
import { redact, safeLog } from '../../security/privacy';
import { inboxMessages, transactions } from '../schema';
import { listAccounts, createPendingAccount, setBalance } from '../repos/accounts';
import { listCategories, listRules } from '../repos/categories';
import { loadBayes } from '../repos/bayes-store';
import { clearInboxError, inboxHashes, inboxTxnIdForHash, logInbox, readInboxTags } from '../repos/inbox';
import { findOrCreateMerchant } from '../repos/merchants';
import { getTxn, insertTxn, recentLedger, syncRefundsForWhom, txnHashes, updateTxn } from '../repos/transactions';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';
import { rememberCategoryChoice } from './quick-tag';

export type IngestStatus = PipelineResult['status'] | 'merged' | 'error';

export interface IngestOutcome {
  status: IngestStatus;
  txnId?: string;
  needsReview?: boolean;
  /** Shortcut answers came with this message but there was no entry to put them on. */
  tagsUnattached?: boolean;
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
  /** Shortcut answers that arrived for a message with no entry to attach them to (nothing was tagged). */
  tagsUnattached: number;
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

export const TAG_NOTES = {
  tagged: 'Tagged from the Shortcut',
  unattached: 'Shortcut answers had no entry to attach to',
  alreadyTagged: 'Already tagged: later Shortcut answers are not used',
  notSaved: "Shortcut answers couldn't be saved; Paisa Book will ask about this payment instead",
  unmatched: (name: string) =>
    `No category called "${name}", so the category was left as it was and Paisa Book will ask about it`,
} as const;

type TagResult = { status: 'applied' | 'already_tagged' | 'missing'; notes: string[] };

/**
 * Runs `fn` inside a savepoint of the open transaction. If it throws, only its own changes are undone and
 * null comes back: the Shortcut's answers are extra, so they must never cost the payment itself.
 * (withTransaction is not re-entrant, so this uses a plain SQLite savepoint.)
 */
async function inSavepoint<T>(ctx: RepoCtx, fn: () => Promise<T>): Promise<T | null> {
  await ctx.db.run(sql`SAVEPOINT shortcut_tags`);
  try {
    const out = await fn();
    await ctx.db.run(sql`RELEASE shortcut_tags`);
    return out;
  } catch (e) {
    safeLog('shortcut answers not applied', String(e));
    await ctx.db.run(sql`ROLLBACK TO shortcut_tags`);
    await ctx.db.run(sql`RELEASE shortcut_tags`);
    return null;
  }
}

/**
 * Applies what the user picked in the Shortcut to a stored entry: right after it is captured (`fresh`), or
 * later when the Shortcut sends the same SMS again with the answers (so a slow answer never holds up the
 * capture). Only the first answer counts: once an entry is tagged, later answers are ignored; an entry
 * that was only skipped on the sheet still takes them. Category and "for whom" only apply to money spent;
 * a note never replaces one already there.
 *
 * A chosen category works like choosing it on the Quick tag sheet: it is confirmed, teaches the category
 * model and becomes the payee's usual category. A category name that matches none of the user's categories
 * is not dropped silently: the entry is left untagged so the sheet asks, and a note says what was sent.
 */
async function applyTags(
  ctx: RepoCtx,
  txnId: string,
  tags: CaptureTags,
  fresh?: { otherReview: boolean },
): Promise<TagResult> {
  const t = await getTxn(ctx, txnId);
  if (!t || t.deletedAt) return { status: 'missing', notes: [] };
  if (t.taggedAt) return { status: 'already_tagged', notes: [TAG_NOTES.alreadyTagged] };
  const spent = t.direction === 'debit' && t.kind === 'expense';
  const cats = spent && (tags.category || tags.forWhom) ? await listCategories(ctx.db, { includeHidden: true }) : [];
  const picked = spent ? resolveCategory(tags.category, tags.forWhom, cats) : null;
  const unmatched = spent && tags.category && !picked ? tags.category : null;
  const aligned = spent
    ? alignCategoryFor(picked ?? t.categoryId, tags.forWhom, cats)
    : { categoryId: t.categoryId, forWhom: null };
  const changed = aligned.categoryId !== t.categoryId && aligned.categoryId != null;
  const chosen = changed || picked != null;
  // Just captured: the payment may still need a look for other reasons (new account, possible duplicate),
  // so only the category's own doubt is cleared. Tagged later: same as answering the Quick tag sheet.
  const review = fresh ? (fresh.otherReview ? ('needs_review' as const) : ('auto' as const)) : ('confirmed' as const);
  await updateTxn(ctx, txnId, {
    ...(changed ? { categoryId: aligned.categoryId } : {}),
    ...(chosen ? { confidence: 100, reviewStatus: review } : {}),
    ...(spent && aligned.forWhom ? { forWhom: aligned.forWhom } : {}),
    ...(tags.note && !t.note ? { note: tags.note } : {}),
    // A category that matched nothing stays open, so the Quick tag sheet still asks about it.
    ...(unmatched ? {} : { taggedAt: new Date().toISOString() }),
  });
  if (changed) {
    const after = await getTxn(ctx, txnId);
    if (after) await rememberCategoryChoice(ctx, t, after);
  }
  if (spent && aligned.forWhom) await syncRefundsForWhom(ctx, txnId, aligned.forWhom);
  return { status: 'applied', notes: unmatched ? [TAG_NOTES.unmatched(unmatched)] : [] };
}

/** applyTags inside a savepoint: a failure leaves the entry untagged (the sheet asks later) and says so. */
async function applyTagsSafely(
  ctx: RepoCtx,
  txnId: string,
  tags: CaptureTags,
  fresh?: { otherReview: boolean },
): Promise<TagResult> {
  return (
    (await inSavepoint(ctx, () => applyTags(ctx, txnId, tags, fresh))) ?? {
      status: 'applied',
      notes: [TAG_NOTES.notSaved],
    }
  );
}

async function existingTxnForHash(ctx: RepoCtx, hash: string): Promise<string | null> {
  const row = await ctx.db
    .select({ id: transactions.id })
    .from(transactions)
    .where(and(eq(transactions.rawHash, hash), isNull(transactions.deletedAt)))
    .get();
  return row?.id ?? (await inboxTxnIdForHash(ctx, hash));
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
    case 'duplicate': {
      // The same SMS again, this time carrying the Shortcut's answers: tag the entry it already made.
      if (input.tags) {
        const id = await existingTxnForHash(ctx, r.rawHash);
        const res = id ? await applyTagsSafely(ctx, id, input.tags) : null;
        if (!id || !res || res.status === 'missing')
          return { status: 'duplicate', tagsUnattached: true, notes: [TAG_NOTES.unattached] };
        if (res.status === 'already_tagged') return { status: 'duplicate', txnId: id, notes: res.notes };
        return { status: 'duplicate', txnId: id, notes: res.notes.length ? res.notes : [TAG_NOTES.tagged] };
      }
      return { status: 'duplicate', notes: [] };
    }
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
      const tagNotes = input.tags ? (await applyTagsSafely(ctx, existing.id, input.tags)).notes : [];
      await logInbox(ctx, { ...base, status: 'parsed', reason: 'merged', txnId: existing.id });
      return { status: 'merged', txnId: existing.id, notes: ['Merged with an entry you already had', ...tagNotes] };
    }
  }

  let categoryId: string | null;
  let confidence: number;
  let refundForWhom: CaptureTags['forWhom'] = null;
  if (d.kind === 'income') {
    categoryId = INCOME_CATEGORY_ID;
    confidence = r.salaryLike ? 90 : 70;
  } else if (d.kind === 'transfer' || d.kind === 'card_payment') {
    categoryId = null;
    confidence = 90;
  } else if (d.kind === 'refund' && r.refundOfId) {
    const orig = await getTxn(ctx, r.refundOfId);
    categoryId = orig?.categoryId ?? null;
    // The refund comes off the person the payment was for (insights by "for whom").
    refundForWhom = orig?.forWhom ?? null;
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
  const otherReview =
    r.account.kind === 'pending' ||
    r.possibleDuplicateOfId != null ||
    (d.kind === 'refund' && !r.refundOfId) ||
    (newMerchant && d.isPersonGuess === true);
  const needsReview = confidence < AUTO_CONFIDENCE || otherReview;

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
    forWhom: refundForWhom,
  });

  if (r.transferWithId) {
    await ctx.db
      .update(transactions)
      .set({ kind: 'transfer', linkedTxnId: id, excludedFromSpend: true, categoryId: null })
      .where(eq(transactions.id, r.transferWithId));
  }
  if (r.balance && accountId) await setBalance(ctx, accountId, r.balance.paise, r.balance.at);
  await logInbox(ctx, { ...base, status: 'parsed', txnId: id });
  // What the user picked in the Shortcut beats the automatic guess. Applied after the payment is stored and
  // in its own savepoint: if it fails, the payment stays and the Quick tag sheet asks instead.
  if (input.tags) notes.push(...(await applyTagsSafely(ctx, id, input.tags, { otherReview })).notes);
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
    tagsUnattached: 0,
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
      // Keep the (encrypted) text and Shortcut answers so the message can be retried from the Inbox with
      // everything it came with. OTPs are never kept (nor their answers, which can't be retried without text).
      try {
        const keep = !isOtpMessage(input.text);
        await logInbox(ctx, {
          receivedAt: input.receivedAt,
          sender: input.sender ?? null,
          text: keep ? input.text : null,
          tags: keep ? (input.tags ?? null) : null,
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
    if (o.tagsUnattached) s.tagsUnattached++;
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

const RETRY_SOURCES: readonly Source[] = ['sms', 'notification', 'paste', 'file'];

/**
 * Tries a failed Inbox message again with everything it first came with: its text, sender, time, source
 * (so a relayed SMS is still a capture the Quick tag sheet asks about) and the Shortcut's answers.
 * Returns null when the message is gone or its text was not kept.
 */
export async function retryInboxMessage(ctx: RepoCtx, inboxId: string): Promise<IngestSummary | null> {
  const row = await ctx.db.select().from(inboxMessages).where(eq(inboxMessages.id, inboxId)).get();
  if (!row || row.status !== 'error' || !row.textEnc) return null;
  const { text, tags } = readInboxTags(ctx, row);
  if (!text) return null;
  const source = (RETRY_SOURCES as readonly string[]).includes(row.source) ? (row.source as Source) : 'paste';
  return ingestMessages(ctx, [{ text, sender: row.sender, receivedAt: row.receivedAt, source, tags }]);
}

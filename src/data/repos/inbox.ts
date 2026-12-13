import { and, desc, eq } from 'drizzle-orm';

import { ulid } from '../../core/ids';
import { parseCaptureTags, type CaptureTags } from '../../core/quicktag/tags';
import { encryptNullable, readField } from '../../security/fieldcrypt';
import { inboxMessages, type InboxMessage } from '../schema';
import type { RepoCtx } from '../types';

export type InboxStatus = InboxMessage['status'];

export interface InboxLogInput {
  receivedAt: string;
  sender?: string | null;
  /** Stored (encrypted) only for unrecognised messages, so the user can review them. Never for OTPs. */
  text?: string | null;
  rawHash: string;
  source: string;
  status: InboxStatus;
  reason?: string | null;
  txnId?: string | null;
  /** The Shortcut's answers, kept (encrypted) only on a failed message so a retry still has them. */
  tags?: CaptureTags | null;
}

function encodeTags(t: CaptureTags | null | undefined): string | null {
  if (!t || !(t.category || t.forWhom || t.note)) return null;
  return JSON.stringify({ category: t.category, forWhom: t.forWhom, note: t.note });
}

function decodeTags(raw: string | null): CaptureTags | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { category?: unknown; forWhom?: unknown; note?: unknown };
    return v && typeof v === 'object' ? parseCaptureTags(v) : null;
  } catch {
    return null;
  }
}

/** Decrypts a stored message's text and Shortcut answers. */
export function readInboxTags(
  ctx: RepoCtx,
  r: Pick<InboxMessage, 'id' | 'textEnc' | 'tagsEnc'>,
): { text: string | null; tags: CaptureTags | null } {
  return {
    text: readField(ctx.keys.dataKey, 'inbox_messages', 'textEnc', r.id, r.textEnc),
    tags: decodeTags(readField(ctx.keys.dataKey, 'inbox_messages', 'tagsEnc', r.id, r.tagsEnc)),
  };
}

export async function logInbox(ctx: RepoCtx, input: InboxLogInput): Promise<void> {
  const id = ulid();
  await ctx.db
    .insert(inboxMessages)
    .values({
      id,
      receivedAt: input.receivedAt,
      sender: input.sender ?? null,
      textEnc: encryptNullable(ctx.keys.dataKey, 'inbox_messages', 'textEnc', id, input.text ?? null),
      rawHash: input.rawHash,
      source: input.source,
      status: input.status,
      reason: input.reason ?? null,
      txnId: input.txnId ?? null,
      tagsEnc: encryptNullable(ctx.keys.dataKey, 'inbox_messages', 'tagsEnc', id, encodeTags(input.tags)),
    })
    .onConflictDoNothing();
}

/** Hashes already handled. Failed ('error') messages are left out so they can be retried. */
export async function inboxHashes(ctx: RepoCtx): Promise<Set<string>> {
  const rows = await ctx.db.select({ h: inboxMessages.rawHash, st: inboxMessages.status }).from(inboxMessages).all();
  return new Set(rows.filter((r) => r.st !== 'error').map((r) => r.h));
}

/** The entry a message was stored as (or merged into), if any. */
export async function inboxTxnIdForHash(ctx: RepoCtx, hash: string): Promise<string | null> {
  const rows = await ctx.db
    .select({ txnId: inboxMessages.txnId })
    .from(inboxMessages)
    .where(eq(inboxMessages.rawHash, hash))
    .all();
  return rows.find((r) => r.txnId)?.txnId ?? null;
}

export async function clearInboxError(ctx: RepoCtx, hash: string): Promise<void> {
  await ctx.db.delete(inboxMessages).where(and(eq(inboxMessages.rawHash, hash), eq(inboxMessages.status, 'error')));
}

export interface InboxView {
  id: string;
  receivedAt: string;
  sender: string | null;
  text: string | null;
  /** How it arrived ('sms' for the relay, 'paste', 'file', ...). */
  source: string;
  /** Shortcut answers kept with a failed message, if any. */
  tags: CaptureTags | null;
  status: InboxStatus;
  reason: string | null;
  txnId: string | null;
}

export async function listInbox(ctx: RepoCtx, status?: InboxStatus, limit = 200): Promise<InboxView[]> {
  const rows = await ctx.db
    .select()
    .from(inboxMessages)
    .where(status ? and(eq(inboxMessages.status, status)) : undefined)
    .orderBy(desc(inboxMessages.receivedAt))
    .limit(limit)
    .all();
  return rows.map((r) => ({
    id: r.id,
    receivedAt: r.receivedAt,
    sender: r.sender,
    ...readInboxTags(ctx, r),
    source: r.source,
    status: r.status,
    reason: r.reason,
    txnId: r.txnId,
  }));
}

/** Dismiss an unrecognised message: keep the hash (so it isn't re-imported), drop the text. */
export async function dismissInbox(ctx: RepoCtx, id: string): Promise<void> {
  await ctx.db
    .update(inboxMessages)
    .set({ status: 'ignored', textEnc: null, tagsEnc: null, reason: 'dismissed' })
    .where(eq(inboxMessages.id, id));
}

export async function lastInboxAt(ctx: RepoCtx): Promise<string | null> {
  const r = await ctx.db
    .select({ at: inboxMessages.receivedAt })
    .from(inboxMessages)
    .orderBy(desc(inboxMessages.receivedAt))
    .limit(1)
    .get();
  return r?.at ?? null;
}

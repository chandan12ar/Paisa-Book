/** Review fixes for Quick tag + Shortcut answers on ingest (synthetic fixtures only). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';

import { createAccount } from '../../../src/data/repos/accounts';
import { createCategory } from '../../../src/data/repos/categories';
import { listInbox } from '../../../src/data/repos/inbox';
import { getMerchant } from '../../../src/data/repos/merchants';
import { getTxn, insertTxn, listTxns } from '../../../src/data/repos/transactions';
import { backfillQuickTagData } from '../../../src/data/services/backfill';
import { applySnapshot, exportSnapshot } from '../../../src/data/services/backup';
import { ingestMessages, registerAfterInsert, retryInboxMessage, TAG_NOTES } from '../../../src/data/services/ingest';
import * as quickTag from '../../../src/data/services/quick-tag';
import { quickTagQueueIds, saveQuickTag, skipQuickTags } from '../../../src/data/services/quick-tag';
import type { CaptureTags } from '../../../src/core/quicktag/tags';
import { applyMigrations, makeTestCtx } from './testdb';

const at = '2026-12-13T10:00:00+05:30';
const SWIGGY = 'Rs.640.00 debited from A/c XX0042 on 13-12-26 to Swiggy UPI Ref TEST640002 -Union Bank';
const ZOMATO = 'Rs.99.00 debited from A/c XX0042 on 13-12-26 to Zomato UPI Ref TEST990002 -Union Bank';
const sms = (text: string, tags?: CaptureTags | null) => ({
  text,
  receivedAt: at,
  source: 'sms' as const,
  sender: 'TEST-UNIONB',
  tags,
});
const tags = (o: Partial<CaptureTags>): CaptureTags => ({ category: null, forWhom: null, note: null, ...o });

async function ctxWithAccount() {
  const ctx = await makeTestCtx();
  await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
  return ctx;
}

afterEach(() => jest.restoreAllMocks());

describe('Shortcut answers never cost a payment', () => {
  it('keeps the payment untagged (and asks later) when applying the answers fails', async () => {
    const ctx = await ctxWithAccount();
    jest.spyOn(quickTag, 'rememberCategoryChoice').mockRejectedValueOnce(new Error('boom'));
    const s = await ingestMessages(ctx, [sms(SWIGGY, tags({ category: 'Gifts', forWhom: 'family', note: 'TEST x' }))]);
    expect(s.added).toBe(1);
    expect(s.errors).toBe(0);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    // Everything the tag step wrote was rolled back; the automatic guess stays.
    expect(t).toMatchObject({ categoryId: 'cat_food_self', forWhom: null, note: null, taggedAt: null });
    expect(s.outcomes[0]!.notes).toContain(TAG_NOTES.notSaved);
    expect(await quickTagQueueIds(ctx)).toEqual([t.id]);
    expect(await listInbox(ctx, 'error')).toHaveLength(0);
  });

  it('a failing answer for an entry already stored leaves the entry as it was', async () => {
    const ctx = await ctxWithAccount();
    const first = await ingestMessages(ctx, [sms(SWIGGY)]);
    jest.spyOn(quickTag, 'rememberCategoryChoice').mockRejectedValueOnce(new Error('boom'));
    const again = await ingestMessages(ctx, [sms(SWIGGY, tags({ category: 'Gifts' }))]);
    expect(again.errors).toBe(0);
    expect(await getTxn(ctx, first.newTxnIds[0]!)).toMatchObject({ categoryId: 'cat_food_self', taggedAt: null });
  });
});

describe('failed messages keep their Shortcut answers for the retry', () => {
  it('stores the answers encrypted and retries with the original source and answers', async () => {
    const ctx = await ctxWithAccount();
    const off = registerAfterInsert(async () => {
      throw new Error('TEST hook failure');
    });
    const s = await ingestMessages(ctx, [
      sms(SWIGGY, tags({ category: 'Gifts', forWhom: 'family', note: 'TEST cake' })),
    ]);
    off();
    expect(s.errors).toBe(1);
    expect(await listTxns(ctx)).toHaveLength(0);
    const dump = JSON.stringify(ctx.raw.prepare('SELECT * FROM inbox_messages').all());
    expect(dump).not.toContain('TEST cake');
    expect(dump).not.toContain('Gifts');
    const [failed] = await listInbox(ctx, 'error');
    expect(failed).toMatchObject({
      source: 'sms',
      sender: 'TEST-UNIONB',
      tags: { category: 'Gifts', forWhom: 'family', note: 'TEST cake' },
    });

    const r = (await retryInboxMessage(ctx, failed!.id))!;
    expect(r.added).toBe(1);
    const t = (await getTxn(ctx, r.newTxnIds[0]!))!;
    expect(t).toMatchObject({ source: 'sms', categoryId: 'cat_gifts', forWhom: 'family', note: 'TEST cake' });
    expect(t.taggedAt).not.toBeNull();
    expect(await listInbox(ctx, 'error')).toHaveLength(0);
  });

  it('a retried relay SMS without answers is still a capture the Quick tag sheet asks about', async () => {
    const ctx = await ctxWithAccount();
    const off = registerAfterInsert(async () => {
      throw new Error('TEST hook failure');
    });
    await ingestMessages(ctx, [sms(SWIGGY)]);
    off();
    const [failed] = await listInbox(ctx, 'error');
    expect(failed!.tags).toBeNull();
    const r = (await retryInboxMessage(ctx, failed!.id))!;
    expect(await quickTagQueueIds(ctx)).toEqual([r.newTxnIds[0]]);
  });

  it('returns null for a message that is gone', async () => {
    const ctx = await makeTestCtx();
    expect(await retryInboxMessage(ctx, 'nope')).toBeNull();
  });
});

describe('skip keeps the door open for a late Shortcut answer', () => {
  it('skipped entries leave the queue but still take the Shortcut answer', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [sms(SWIGGY), sms(ZOMATO)]);
    await skipQuickTags(ctx, s.newTxnIds);
    expect(await quickTagQueueIds(ctx)).toEqual([]);
    const skipped = ctx.raw.prepare('SELECT taggedAt, quickTagSkippedAt FROM transactions').all() as {
      taggedAt: string | null;
      quickTagSkippedAt: string | null;
    }[];
    expect(skipped.every((r) => r.taggedAt === null && r.quickTagSkippedAt !== null)).toBe(true);

    const late = await ingestMessages(ctx, [sms(SWIGGY, tags({ forWhom: 'friends', note: 'TEST late' }))]);
    expect(late.outcomes[0]!.notes).toContain(TAG_NOTES.tagged);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    expect(t).toMatchObject({ categoryId: 'cat_food_friends', forWhom: 'friends', note: 'TEST late' });
    expect(t.taggedAt).not.toBeNull();
    expect(await quickTagQueueIds(ctx)).toEqual([]);
  });

  it('skipping an entry already tagged changes nothing', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [sms(SWIGGY, tags({ forWhom: 'self' }))]);
    await skipQuickTags(ctx, s.newTxnIds);
    const row = ctx.raw.prepare('SELECT quickTagSkippedAt FROM transactions').get() as { quickTagSkippedAt: null };
    expect(row.quickTagSkippedAt).toBeNull();
  });
});

describe('a category name that matches nothing', () => {
  it('is not dropped silently: the entry stays open for the sheet and a note says what was sent', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [
      sms(SWIGGY, tags({ category: 'Zzqx Stuff', forWhom: 'family', note: 'TEST n' })),
    ]);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    expect(t.taggedAt).toBeNull();
    // What did match is kept: for whom and the note.
    expect(t).toMatchObject({ categoryId: 'cat_food_family', forWhom: 'family', note: 'TEST n' });
    expect(s.outcomes[0]!.notes).toContain(TAG_NOTES.unmatched('Zzqx Stuff'));
    expect(s.outcomes[0]!.notes.join(' ')).toMatch(/No category called "Zzqx Stuff"/);
    expect(await quickTagQueueIds(ctx)).toEqual([t.id]);
  });

  it('the same for an entry already stored', async () => {
    const ctx = await ctxWithAccount();
    const first = await ingestMessages(ctx, [sms(SWIGGY)]);
    const again = await ingestMessages(ctx, [sms(SWIGGY, tags({ category: 'Zzqx Stuff' }))]);
    expect(again.outcomes[0]!.notes).toContain(TAG_NOTES.unmatched('Zzqx Stuff'));
    expect((await getTxn(ctx, first.newTxnIds[0]!))!.taggedAt).toBeNull();
  });
});

describe('Shortcut answers with nothing to attach to', () => {
  it('are reported, not counted as a plain duplicate', async () => {
    const ctx = await ctxWithAccount();
    const otp = 'Your OTP is 000123 for TEST login. Do not share it with anyone.';
    await ingestMessages(ctx, [sms(otp)]);
    const s = await ingestMessages(ctx, [sms(otp, tags({ note: 'TEST nothing' }))]);
    expect(s.duplicates).toBe(1);
    expect(s.tagsUnattached).toBe(1);
    expect(s.outcomes[0]).toMatchObject({ status: 'duplicate', tagsUnattached: true });
    expect(s.outcomes[0]!.notes).toEqual([TAG_NOTES.unattached]);
  });

  it('an entry that was deleted has nothing to attach to either', async () => {
    const ctx = await ctxWithAccount();
    const first = await ingestMessages(ctx, [sms(SWIGGY)]);
    ctx.raw.prepare('UPDATE transactions SET deletedAt = ? WHERE id = ?').run(at, first.newTxnIds[0]!);
    const s = await ingestMessages(ctx, [sms(SWIGGY, tags({ forWhom: 'self' }))]);
    expect(s.tagsUnattached).toBe(1);
  });
});

describe('a category from the Shortcut on an entry already stored', () => {
  it('is confirmed and remembered for the payee, like the Quick tag sheet', async () => {
    const ctx = await ctxWithAccount();
    const first = await ingestMessages(ctx, [sms(SWIGGY)]);
    const id = first.newTxnIds[0]!;
    await ingestMessages(ctx, [sms(SWIGGY, tags({ category: 'Gifts' }))]);
    const t = (await getTxn(ctx, id))!;
    expect(t).toMatchObject({ categoryId: 'cat_gifts', reviewStatus: 'confirmed', confidence: 100 });
    expect((await getMerchant(ctx, t.merchantId!))!.defaultCategoryId).toBe('cat_gifts');
    // The payee's next payment is filed under the remembered category.
    const next = await ingestMessages(ctx, [
      sms('Rs.120.00 debited from A/c XX0042 on 13-12-26 to Swiggy UPI Ref TEST120002 -Union Bank'),
    ]);
    expect((await getTxn(ctx, next.newTxnIds[0]!))!.categoryId).toBe('cat_gifts');
  });
});

describe('refunds follow the payment they belong to', () => {
  const ORDER = 'Rs.349.00 debited from A/c XX0042 on 12-12-26 to AMAZON UPI Ref TEST349001 -Union Bank';
  const REFUND = 'Refund of Rs.349.00 from AMAZON credited to your A/c XX0042 on 13-12-2026 UPI Ref TEST349001';

  it('copies "for whom" from the payment at ingest and when the payment is tagged later', async () => {
    const ctx = await ctxWithAccount();
    const o = await ingestMessages(ctx, [sms(ORDER, tags({ forWhom: 'family' }))]);
    const r = await ingestMessages(ctx, [sms(REFUND)]);
    const refund = (await getTxn(ctx, r.newTxnIds[0]!))!;
    expect(refund).toMatchObject({ kind: 'refund', linkedTxnId: o.newTxnIds[0], forWhom: 'family' });

    await saveQuickTag(ctx, o.newTxnIds[0]!, { categoryId: null, forWhom: 'friends', note: '' });
    expect((await getTxn(ctx, refund.id))!.forWhom).toBe('friends');
  });
});

describe('Quick tag data step (startup and restore)', () => {
  it('fills "for whom" for food categories the user made, and marks old entries handled', async () => {
    const ctx = await makeTestCtx();
    const snacksFriends = await createCategory(ctx.db, { name: 'Snacks – Friends', emoji: '🍿', color: '#000000' });
    const old = new Date(Date.now() - 10 * 86_400_000).toISOString();
    const base = { date: '2026-12-01', amount: 100, direction: 'debit' as const, kind: 'expense' as const };
    const oldId = await insertTxn(ctx, { ...base, source: 'sms', categoryId: snacksFriends });
    const freshId = await insertTxn(ctx, { ...base, source: 'sms', categoryId: snacksFriends });
    ctx.raw.prepare('UPDATE transactions SET createdAt = ?, updatedAt = ? WHERE id = ?').run(old, old, oldId);

    await backfillQuickTagData(ctx.db);
    await backfillQuickTagData(ctx.db); // idempotent
    const rows = ctx.raw.prepare('SELECT id, forWhom, taggedAt FROM transactions').all() as {
      id: string;
      forWhom: string | null;
      taggedAt: string | null;
    }[];
    expect(rows.find((r) => r.id === oldId)).toMatchObject({ forWhom: 'friends', taggedAt: old });
    // Still waiting for its Quick tag: left alone.
    expect(rows.find((r) => r.id === freshId)).toMatchObject({ forWhom: null, taggedAt: null });
  });

  it('restoring a backup from before Quick tag marks all its entries handled', async () => {
    const a = await makeTestCtx();
    const cat = await createCategory(a.db, { name: 'Chai – Family', emoji: '☕', color: '#000000' });
    await insertTxn(a, {
      date: '2026-12-12',
      amount: 100,
      direction: 'debit',
      kind: 'expense',
      source: 'sms',
      categoryId: cat,
    });
    const snap = await exportSnapshot(a);
    for (const r of snap.tables.transactions) {
      delete r.forWhom;
      delete r.taggedAt;
      delete r.quickTagSkippedAt;
    }
    const b = await makeTestCtx();
    await applySnapshot(b, JSON.parse(JSON.stringify(snap)));
    const [t] = await listTxns(b);
    expect(t!.taggedAt).not.toBeNull();
    expect(t!.forWhom).toBe('family');
    expect(await quickTagQueueIds(b)).toEqual([]);
  });

  it('a current backup keeps its recent untagged captures waiting', async () => {
    const a = await ctxWithAccount();
    const s = await ingestMessages(a, [sms(SWIGGY)]);
    const b = await makeTestCtx();
    await applySnapshot(b, JSON.parse(JSON.stringify(await exportSnapshot(a))));
    expect(await quickTagQueueIds(b)).toEqual(s.newTxnIds);
  });

  it('runs on a database migrated to 0002 (columns exist)', () => {
    const raw = new DatabaseSync(':memory:');
    applyMigrations(raw);
    const cols = (raw.prepare("SELECT name FROM pragma_table_info('transactions')").all() as { name: string }[]).map(
      (c) => c.name,
    );
    expect(cols).toContain('quickTagSkippedAt');
    const inboxCols = (
      raw.prepare("SELECT name FROM pragma_table_info('inbox_messages')").all() as { name: string }[]
    ).map((c) => c.name);
    expect(inboxCols).toContain('tagsEnc');
    const sqlText = readFileSync(join(__dirname, '../../../src/data/migrations/0002_quick_tag_skip.sql'), 'utf8');
    expect(sqlText).toMatch(/quickTagSkippedAt/);
  });
});

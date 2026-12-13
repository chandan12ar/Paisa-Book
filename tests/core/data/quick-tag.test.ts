import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// eslint-disable-next-line import/no-unresolved
import { DatabaseSync } from 'node:sqlite';

import { createAccount } from '../../../src/data/repos/accounts';
import { findOrCreateMerchant, getMerchant } from '../../../src/data/repos/merchants';
import { getTxn, insertTxn, listTxns, updateTxn } from '../../../src/data/repos/transactions';
import { applySnapshot, exportSnapshot } from '../../../src/data/services/backup';
import { ingestMessages } from '../../../src/data/services/ingest';
import {
  countUntagged,
  quickTagQueueIds,
  quickTagSuggestion,
  recentCategoryIds,
  saveQuickTag,
  skipQuickTags,
} from '../../../src/data/services/quick-tag';
import { saveTxnForm } from '../../../src/data/services/txn-actions';
import { applyMigrations, makeTestCtx } from './testdb';

const at = '2026-12-13T10:00:00+05:30';
const SWIGGY = 'Rs.640.00 debited from A/c XX0042 on 13-12-26 to Swiggy UPI Ref TEST640001 -Union Bank';
const sms = (text: string, tags?: Parameters<typeof ingestMessages>[1][number]['tags']) => ({
  text,
  receivedAt: at,
  source: 'sms' as const,
  sender: null,
  tags,
});

async function ctxWithAccount() {
  const ctx = await makeTestCtx();
  await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
  return ctx;
}

describe('migration 0001_quick_tag', () => {
  it('adds the columns and treats older entries as already handled', () => {
    const raw = new DatabaseSync(':memory:');
    applyMigrations(raw, 1); // the database as it was before this feature
    const insert = raw.prepare(
      `INSERT INTO transactions (id, date, amount, direction, kind, categoryId, source, updatedAt)
       VALUES (?, '2026-12-01', 100, 'debit', 'expense', ?, 'sms', '2026-12-01T10:00:00.000Z')`,
    );
    insert.run('t_self', 'cat_food_self');
    insert.run('t_family', 'cat_food_family');
    insert.run('t_friends', 'cat_food_friends');
    insert.run('t_travel', 'cat_travel');
    const sqlText = readFileSync(join(__dirname, '../../../src/data/migrations/0001_quick_tag.sql'), 'utf8');
    for (const stmt of sqlText.split('--> statement-breakpoint')) if (stmt.trim()) raw.exec(stmt);
    const rows = raw.prepare('SELECT id, forWhom, taggedAt FROM transactions ORDER BY id').all() as {
      id: string;
      forWhom: string | null;
      taggedAt: string | null;
    }[];
    expect(rows).toEqual([
      { id: 't_family', forWhom: 'family', taggedAt: '2026-12-01T10:00:00.000Z' },
      { id: 't_friends', forWhom: 'friends', taggedAt: '2026-12-01T10:00:00.000Z' },
      { id: 't_self', forWhom: 'self', taggedAt: '2026-12-01T10:00:00.000Z' },
      { id: 't_travel', forWhom: null, taggedAt: '2026-12-01T10:00:00.000Z' },
    ]);
  });
});

describe('for whom in the repo', () => {
  it('round-trips for whom and keeps the note encrypted', async () => {
    const ctx = await makeTestCtx();
    const id = await insertTxn(ctx, {
      date: '2026-12-13',
      amount: 64000,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      categoryId: 'cat_food_friends',
      note: 'TEST birthday treat',
      forWhom: 'friends',
      taggedAt: '2026-12-13T05:00:00.000Z',
    });
    const t = await getTxn(ctx, id);
    expect(t).toMatchObject({ forWhom: 'friends', taggedAt: '2026-12-13T05:00:00.000Z', note: 'TEST birthday treat' });
    const stored = ctx.raw.prepare('SELECT note, forWhom FROM transactions WHERE id = ?').get(id) as {
      note: string;
      forWhom: string;
    };
    expect(stored.note).not.toContain('birthday');
    expect(stored.forWhom).toBe('friends');
    await updateTxn(ctx, id, { forWhom: null });
    expect((await getTxn(ctx, id))!.forWhom).toBeNull();
  });

  it('travels in a backup and restores; an old backup without the columns restores as handled', async () => {
    const a = await makeTestCtx();
    const id = await insertTxn(a, {
      date: '2026-12-13',
      amount: 500,
      direction: 'debit',
      kind: 'expense',
      source: 'sms',
      forWhom: 'family',
      taggedAt: '2026-12-13T05:00:00.000Z',
      note: 'TEST note',
    });
    const snap = await exportSnapshot(a);
    expect(snap.tables.transactions[0]).toMatchObject({ forWhom: 'family', taggedAt: '2026-12-13T05:00:00.000Z' });
    expect(JSON.stringify(snap)).not.toContain('TEST note');
    const b = await makeTestCtx();
    await applySnapshot(b, JSON.parse(JSON.stringify(snap)));
    expect(await getTxn(b, id)).toMatchObject({ forWhom: 'family', note: 'TEST note' });

    // A backup made before this feature has no forWhom/taggedAt: restored entries are not tagged,
    // and (being old captures) never pop up in Quick tag.
    const old = JSON.parse(JSON.stringify(snap)) as typeof snap;
    for (const r of old.tables.transactions) {
      delete r.forWhom;
      delete r.taggedAt;
      r.createdAt = '2026-01-01T00:00:00.000Z';
    }
    const c = await makeTestCtx();
    await applySnapshot(c, old);
    expect((await getTxn(c, id))!.forWhom).toBeNull();
    expect(await quickTagQueueIds(c)).toEqual([]);
  });
});

describe('Shortcut answers on ingest', () => {
  it('applies category, for whom and note to a new capture (your choice beats the guess)', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [
      sms(SWIGGY, { category: 'Food', forWhom: 'friends', note: 'TEST team lunch' }),
    ]);
    expect(s.added).toBe(1);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    expect(t).toMatchObject({ categoryId: 'cat_food_friends', forWhom: 'friends', note: 'TEST team lunch' });
    expect(t.confidence).toBe(100);
    expect(t.taggedAt).not.toBeNull();
    expect(await quickTagQueueIds(ctx)).toEqual([]); // answered already: no pop-up
  });

  it('a plain capture is untagged and waits for a Quick tag', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [sms(SWIGGY)]);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    expect(t).toMatchObject({ categoryId: 'cat_food_self', forWhom: null, taggedAt: null, note: null });
    expect(await quickTagQueueIds(ctx)).toEqual([t.id]);
    expect(await countUntagged(ctx)).toBe(1);
  });

  it('tags the earlier entry when the same SMS comes back with answers; the first answer wins', async () => {
    const ctx = await ctxWithAccount();
    const first = await ingestMessages(ctx, [sms(SWIGGY)]);
    const id = first.newTxnIds[0]!;
    await updateTxn(ctx, id, { note: 'TEST kept' });
    const again = await ingestMessages(ctx, [sms(SWIGGY, { category: 'Gifts', forWhom: 'family', note: 'TEST new' })]);
    expect(again.duplicates).toBe(1);
    expect(again.added).toBe(0);
    expect(await getTxn(ctx, id)).toMatchObject({ categoryId: 'cat_gifts', forWhom: 'family', note: 'TEST kept' });
    await ingestMessages(ctx, [sms(SWIGGY, { category: 'Travel', forWhom: 'self', note: null })]);
    expect(await getTxn(ctx, id)).toMatchObject({ categoryId: 'cat_gifts', forWhom: 'family' });
    expect((await listTxns(ctx)).length).toBe(1);
  });

  it('ignores category and for whom on money coming in, keeps the note', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [
      sms('Rs.5,000.00 credited to A/c XX0042 on 13-12-26 by NEFT from TEST EMPLOYER Ref TEST500001 -Union Bank', {
        category: 'Food',
        forWhom: 'friends',
        note: 'TEST bonus',
      }),
    ]);
    const t = (await getTxn(ctx, s.newTxnIds[0]!))!;
    expect(t.direction).toBe('credit');
    expect(t.categoryId).not.toBe('cat_food_friends');
    expect(t).toMatchObject({ forWhom: null, note: 'TEST bonus' });
  });
});

describe('Quick tag service', () => {
  it('suggests the last answer for the same payee, else the automatic category', async () => {
    const ctx = await ctxWithAccount();
    const s1 = await ingestMessages(ctx, [sms(SWIGGY)]);
    const first = (await getTxn(ctx, s1.newTxnIds[0]!))!;
    expect(await quickTagSuggestion(ctx, first)).toEqual({
      categoryId: 'cat_food_self',
      forWhom: 'self',
      fromMemory: false,
    });
    await saveQuickTag(ctx, first.id, { categoryId: 'cat_food_self', forWhom: 'family', note: '' });
    const s2 = await ingestMessages(ctx, [
      sms('Rs.310.00 debited from A/c XX0042 on 13-12-26 to Swiggy UPI Ref TEST310001 -Union Bank'),
    ]);
    const second = (await getTxn(ctx, s2.newTxnIds[0]!))!;
    expect(await quickTagSuggestion(ctx, second)).toEqual({
      categoryId: 'cat_food_family',
      forWhom: 'family',
      fromMemory: true,
    });
  });

  it('saves the answers, confirms a changed category and remembers it for the payee', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [sms(SWIGGY)]);
    const id = s.newTxnIds[0]!;
    await saveQuickTag(ctx, id, { categoryId: 'cat_food_self', forWhom: 'friends', note: ' TEST cake ' });
    const t = (await getTxn(ctx, id))!;
    expect(t).toMatchObject({
      categoryId: 'cat_food_friends',
      forWhom: 'friends',
      note: 'TEST cake',
      reviewStatus: 'confirmed',
      confidence: 100,
    });
    expect(t.taggedAt).not.toBeNull();
    expect((await getMerchant(ctx, t.merchantId!))!.defaultCategoryId).toBe('cat_food_friends');
    expect(await quickTagQueueIds(ctx)).toEqual([]);
    expect((await recentCategoryIds(ctx))[0]).toBe('cat_food_friends');
  });

  it('does not make a person payee remember a category', async () => {
    // Filed under People by the automatic guess (isPerson is only set once the user says so).
    const ctx = await makeTestCtx();
    const { merchant } = await findOrCreateMerchant(ctx, 'vpa:test0001@ybl', 'Test Person', true);
    const id = await insertTxn(ctx, {
      date: '2026-12-13',
      amount: 20000,
      direction: 'debit',
      kind: 'expense',
      source: 'sms',
      merchantId: merchant.id,
      categoryId: 'cat_people',
    });
    await saveQuickTag(ctx, id, { categoryId: 'cat_gifts', forWhom: 'family', note: '' });
    expect((await getTxn(ctx, id))!.categoryId).toBe('cat_gifts');
    expect((await getMerchant(ctx, merchant.id))!.defaultCategoryId).toBeNull();
  });

  it('skip stops asking without tagging', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [
      sms(SWIGGY),
      sms('Rs.99.00 debited from A/c XX0042 on 13-12-26 to Zomato UPI Ref TEST990001 -Union Bank'),
    ]);
    expect((await quickTagQueueIds(ctx)).length).toBe(2);
    expect(await quickTagQueueIds(ctx, new Date(), new Set([s.newTxnIds[0]!]))).toEqual([s.newTxnIds[1]!]);
    await skipQuickTags(ctx, s.newTxnIds);
    expect(await countUntagged(ctx)).toBe(0);
    expect((await getTxn(ctx, s.newTxnIds[0]!))!.forWhom).toBeNull();
  });

  it('saving from the edit form sets for whom and counts as answered', async () => {
    const ctx = await ctxWithAccount();
    const s = await ingestMessages(ctx, [sms(SWIGGY)]);
    const id = s.newTxnIds[0]!;
    const t = (await getTxn(ctx, id))!;
    await saveTxnForm(
      ctx,
      {
        direction: 'debit',
        kind: 'expense',
        amount: t.amount,
        merchantName: t.merchantName ?? '',
        categoryId: t.categoryId,
        accountId: t.accountId,
        date: t.date,
        time: t.time,
        payMethod: t.payMethod,
        note: '',
        tags: [],
        forWhom: 'other',
      },
      id,
    );
    expect(await getTxn(ctx, id)).toMatchObject({ forWhom: 'other' });
    expect(await countUntagged(ctx)).toBe(0);
  });
});

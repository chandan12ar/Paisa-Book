/**
 * End-to-end SMS pipeline without a network (CLAUDE.md §8.2, §8.6):
 * Shortcut POST → fake relay (seals each SMS exactly like the Worker, using relay/src/crypto.ts)
 * → app pairs, pulls, decrypts, ingests into an in-memory database, acks → relay deletes.
 * Synthetic data only: last4 0000–0099, references start with TEST.
 */
import { importDevicePublicKey, seal } from '../../relay/src/crypto';
import { rawHash } from '../../src/core/hash';
import { createAccount, listAccounts } from '../../src/data/repos/accounts';
import { listInbox } from '../../src/data/repos/inbox';
import { getTxn, listTxns, txnHashes } from '../../src/data/repos/transactions';
import { retryInboxMessage } from '../../src/data/services/ingest';
import { RelayError, type FetchLike } from '../../src/relay/client';
import { sha256HexOf } from '../../src/relay/crypto';
import { pairRelay, syncRelay, unpairRelay } from '../../src/relay/manager';
import { makeTestCtx } from '../core/data/testdb';

// The Keychain (expo-secure-store) as an in-memory map: the manager keeps the device key and tokens there.
const mockKeychain = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'WHEN_UNLOCKED_THIS_DEVICE_ONLY',
  getItemAsync: async (k: string) => mockKeychain.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => {
    mockKeychain.set(k, v);
  },
  deleteItemAsync: async (k: string) => {
    mockKeychain.delete(k);
  },
}));

const RELAY_URL = 'https://paisa-book-relay.test.workers.dev';
const PAIRING_SECRET = 'TEST-pairing-secret-0000000000';
const RELAY_NOW = Date.parse('2026-12-13T05:00:00.000Z'); // 10:30 IST
const SMS_TS = '2026-12-13T10:00:00+05:30';

/** Copy of the Worker's second-line filter (relay/src/index.ts SENSITIVE_RE). */
const RELAY_SENSITIVE_RE = /\b(otp|one[\s-]?time\s*password|verification\s*code|do not share|cvv|pin)\b/i;

interface StoredMsg {
  id: string;
  eph: string;
  iv: string;
  ct: string;
  text: string; // kept by the fake only so the test can check what was saved before an ack
}

interface ShortcutPost {
  text: string;
  sender?: string;
  ts?: string;
  category?: string;
  forWhom?: string;
  note?: string;
}

/** In-memory Paisa Book Relay with the Worker's routes, auth and sealing, served through the app's FetchLike. */
function fakeRelay(opts: { relayDropsSensitive?: boolean } = {}) {
  const dropSensitive = opts.relayDropsSensitive ?? true;
  let device: { pubkey: string; ingestTokenHash: string; pullTokenHash: string } | null = null;
  let ingestToken = '';
  let seq = 0;
  const msgs: StoredMsg[] = [];
  const acked: string[] = [];
  const log: string[] = [];
  let failNextAck = false;
  let onAck: ((ids: string[]) => Promise<void>) | null = null;

  const res = (status: number, body: unknown = {}) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
  const bearer = (h?: Record<string, string>) => (h?.Authorization ?? '').replace(/^Bearer /, '');

  const fetchImpl: FetchLike = async (input, init) => {
    const u = new URL(input);
    const route = `${init?.method ?? 'GET'} ${u.pathname}`;
    log.push(route);
    switch (route) {
      case 'POST /v1/pair': {
        if (init?.headers?.['X-Pairing-Secret'] !== PAIRING_SECRET) return res(401);
        if (device && init.headers['X-Replace-Device'] !== '1') return res(409);
        const body = JSON.parse(init.body ?? '{}') as { pubkey: string; pullTokenHash: string };
        await importDevicePublicKey(body.pubkey); // rejects a bad key like the Worker
        ingestToken = `TEST-ingest-token-${'0'.repeat(20)}`;
        device = { pubkey: body.pubkey, ingestTokenHash: sha256HexOf(ingestToken), pullTokenHash: body.pullTokenHash };
        msgs.length = 0;
        return res(200, { ingestToken });
      }
      case 'POST /v1/ingest': {
        if (!device || sha256HexOf(bearer(init?.headers)) !== device.ingestTokenHash) return res(401);
        const body = JSON.parse(init?.body ?? '{}') as ShortcutPost;
        const text = body.text.trim();
        if (dropSensitive && RELAY_SENSITIVE_RE.test(text)) return res(204);
        const tags: Record<string, string> = {};
        for (const k of ['category', 'forWhom', 'note'] as const) if (body[k]?.trim()) tags[k] = body[k]!.trim();
        const id = `01JTEST${String(++seq).padStart(19, '0')}`; // 26 chars, sorts like a ULID
        const sealed = await seal(
          await importDevicePublicKey(device.pubkey),
          id,
          JSON.stringify({
            v: 1,
            text,
            sender: body.sender ?? null,
            ts: body.ts ?? null,
            receivedAt: new Date(RELAY_NOW).toISOString(),
            ...tags,
          }),
        );
        msgs.push({ id, ...sealed, text });
        return res(204);
      }
      case 'GET /v1/pull': {
        if (!device || sha256HexOf(bearer(init?.headers)) !== device.pullTokenHash) return res(401);
        const after = u.searchParams.get('after') ?? '';
        const limit = Math.min(Number(u.searchParams.get('limit') ?? 100) || 100, 100);
        const items = msgs
          .filter((m) => m.id > after)
          .sort((a, b) => (a.id < b.id ? -1 : 1))
          .slice(0, limit)
          .map(({ id, eph, iv, ct }) => ({ id, eph, iv, ct, createdAt: RELAY_NOW }));
        return res(200, { items });
      }
      case 'POST /v1/ack': {
        if (!device || sha256HexOf(bearer(init?.headers)) !== device.pullTokenHash) return res(401);
        if (failNextAck) {
          failNextAck = false;
          throw new Error('network down'); // the app's call() turns this into RelayError('network')
        }
        const { ids } = JSON.parse(init?.body ?? '{}') as { ids: string[] };
        if (onAck) await onAck(ids);
        for (const id of ids) {
          const i = msgs.findIndex((m) => m.id === id);
          if (i >= 0) msgs.splice(i, 1);
        }
        acked.push(...ids);
        return res(200, { deleted: ids.length });
      }
      default:
        return res(404);
    }
  };

  /** What the iPhone Shortcut does: POST the SMS (and optional Quick tag answers) with the ingest token. */
  async function shortcut(post: ShortcutPost): Promise<number> {
    const r = await fetchImpl(`${RELAY_URL}/v1/ingest`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ingestToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: 'VM-TESTBK', ts: SMS_TS, ...post }),
    });
    return r.status;
  }

  return {
    fetchImpl,
    shortcut,
    msgs,
    acked,
    log,
    failAckOnce: () => {
      failNextAck = true;
    },
    setOnAck: (fn: (ids: string[]) => Promise<void>) => {
      onAck = fn;
    },
  };
}

// Synthetic bank texts (formats from tests/fixtures/sms, own last4 and references).
const UNION_DEBIT =
  'A/c *0042 Debited for Rs:250.00 on 13-12-2026 09:21:33 by Mob Bk ref no TEST420001 Avl Bal Rs:12,345.67.If not you, Call the bank -Union Bank of India';
const UNION_CREDIT =
  'A/c *0042 Credited for Rs:5,000.00 on 13-12-2026 09:32:11 by RAVI KUMAR ref no TEST420002 Avl Bal Rs:17,345.67 -Union Bank of India';
const ICICI_DEBIT =
  'ICICI Bank Acct XX055 debited for Rs 640.00 on 13-Dec-26; SWIGGY credited. UPI:TEST550001. Call the bank for dispute.';
const ICICI_CREDIT =
  'Dear Customer, Acct XX055 is credited with Rs 1,250.00 on 13-Dec-26 from PRIYA SHARMA. UPI:TEST550002-ICICI Bank.';
const UNION_OTP = '482913 is your OTP for transaction of Rs.1,200.00 on Union Bank card. Do not share it with anyone.';
const ICICI_OTP =
  'Dear Customer, 739201 is the OTP for your transaction of INR 999.00 at FLIPKART on ICICI Bank Card XX0045. OTPs are SECRET. DO NOT share.';

async function setup(opts: { relayDropsSensitive?: boolean } = {}) {
  mockKeychain.clear();
  const ctx = await makeTestCtx();
  const unionId = await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
  const iciciId = await createAccount(ctx, { name: 'ICICI', bank: 'icici', last4: '0055', type: 'savings' });
  const relay = fakeRelay(opts);
  const state = await pairRelay(RELAY_URL, PAIRING_SECRET, relay.fetchImpl);
  expect(state).toMatchObject({ paired: true, url: RELAY_URL, ingestToken: expect.stringMatching(/^TEST-/) });
  return { ctx, relay, unionId, iciciId };
}

/** Every acked message must already be in the database (as a transaction or an Inbox row). */
function requireSavedBeforeAck(ctx: Awaited<ReturnType<typeof makeTestCtx>>, relay: ReturnType<typeof fakeRelay>) {
  const violations: string[] = [];
  relay.setOnAck(async (ids) => {
    // Any Inbox row counts, a failed ('error') one too: it keeps the text and answers for a retry.
    const inbox = ctx.raw.prepare('SELECT rawHash FROM inbox_messages').all() as { rawHash: string }[];
    const saved = new Set([...inbox.map((r) => r.rawHash), ...(await txnHashes(ctx))]);
    for (const id of ids) {
      const m = relay.msgs.find((x) => x.id === id);
      if (!m || !saved.has(rawHash(m.text))) violations.push(id);
    }
  });
  return violations;
}

const dbDump = (ctx: { raw: { prepare: (q: string) => { all: () => unknown[] } } }) =>
  ['transactions', 'inbox_messages', 'accounts', 'merchants', 'settings']
    .map((t) => JSON.stringify(ctx.raw.prepare(`SELECT * FROM ${t}`).all()))
    .join('\n');

afterEach(async () => {
  await unpairRelay();
});

describe('SMS pipeline: Shortcut → relay → app → database', () => {
  test('pairing keeps the private key on the phone and sends only the public key', async () => {
    const { relay } = await setup();
    expect(relay.log).toEqual(['POST /v1/pair']);
    const priv = mockKeychain.get('paisabook.relay.priv.v1');
    expect(priv).toMatch(/^[0-9a-f]{64}$/);
    // The relay holds ciphertext only: the stored text is not in any sealed field.
    await relay.shortcut({ text: UNION_DEBIT });
    const m = relay.msgs[0]!;
    expect(`${m.eph}${m.iv}${m.ct}`).not.toContain('TEST420001');
  });

  test('debits and credits from Union Bank and ICICI become transactions on the right accounts', async () => {
    const { ctx, relay, unionId, iciciId } = await setup();
    const violations = requireSavedBeforeAck(ctx, relay);
    for (const text of [UNION_DEBIT, UNION_CREDIT, ICICI_DEBIT, ICICI_CREDIT])
      expect(await relay.shortcut({ text })).toBe(204);
    expect(relay.msgs).toHaveLength(4);

    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report).toMatchObject({ ok: true, received: 4, error: null });
    expect(report.summary).toMatchObject({ added: 4, errors: 0, duplicates: 0 });

    const txns = await listTxns(ctx);
    expect(txns).toHaveLength(4);
    const by = (amount: number) => txns.find((t) => t.amount === amount)!;
    expect(by(250_00)).toMatchObject({ direction: 'debit', accountId: unionId, date: '2026-12-13' });
    expect(by(5000_00)).toMatchObject({ direction: 'credit', accountId: unionId });
    expect(by(640_00)).toMatchObject({ direction: 'debit', accountId: iciciId });
    expect(by(1250_00)).toMatchObject({ direction: 'credit', accountId: iciciId });
    expect(txns.every((t) => t.source === 'sms')).toBe(true);
    expect(txns.every((t) => Number.isInteger(t.amount))).toBe(true);

    // No new accounts were invented; the Union balance came from the last Union SMS.
    const accounts = await listAccounts(ctx);
    expect(accounts.filter((a) => a.pending)).toHaveLength(0);
    expect(accounts.find((a) => a.id === unionId)!.lastBalance).toBe(17_345_67);

    // Acked after saving, and the relay is empty.
    expect(violations).toEqual([]);
    expect(relay.acked).toHaveLength(4);
    expect(relay.msgs).toHaveLength(0);
    // A second sync finds nothing and changes nothing.
    const again = await syncRelay(ctx, relay.fetchImpl);
    expect(again).toMatchObject({ ok: true, received: 0 });
    expect(await listTxns(ctx)).toHaveLength(4);
  });

  test('an unknown last4 opens a pending account and asks for review', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({
      text: 'A/c *0077 Debited for Rs:99.00 on 13-12-2026 09:00:00 by Mob Bk ref no TEST770001 -Union Bank of India',
    });
    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report.summary).toMatchObject({ added: 1, needsReview: 1 });
    const pending = (await listAccounts(ctx)).find((a) => a.pending)!;
    expect(pending.last4).toBe('0077');
    expect((await listTxns(ctx))[0]).toMatchObject({ amount: 99_00, accountId: pending.id });
  });

  test('OTP texts are never stored, even when the relay lets one through', async () => {
    // Relay filter on: the OTP is dropped at the relay and never reaches the phone.
    const a = await setup();
    expect(await a.relay.shortcut({ text: UNION_OTP })).toBe(204);
    expect(a.relay.msgs).toHaveLength(0);

    // Relay filter off (an older relay, or a wording it misses): the app is the last line.
    const { ctx, relay } = await setup({ relayDropsSensitive: false });
    const violations = requireSavedBeforeAck(ctx, relay);
    await relay.shortcut({ text: UNION_OTP });
    await relay.shortcut({ text: ICICI_OTP, note: 'TEST 739201' });
    await relay.shortcut({ text: UNION_DEBIT });
    expect(relay.msgs).toHaveLength(3);
    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report).toMatchObject({ ok: true, received: 3 });
    expect(report.summary).toMatchObject({ added: 1, ignored: 2 });
    expect(await listTxns(ctx)).toHaveLength(1);

    const dump = dbDump(ctx);
    for (const secret of ['482913', '739201', 'FLIPKART']) expect(dump).not.toContain(secret);
    const otpRows = ctx.raw.prepare("SELECT textEnc, tagsEnc FROM inbox_messages WHERE reason = 'otp'").all() as {
      textEnc: string | null;
      tagsEnc: string | null;
    }[];
    expect(otpRows).toHaveLength(2);
    expect(otpRows.every((r) => r.textEnc === null && r.tagsEnc === null)).toBe(true);
    // Acked (dropped from the relay) once logged by hash only.
    expect(violations).toEqual([]);
    expect(relay.msgs).toHaveLength(0);
  });

  test('the same SMS from two Shortcut automations is stored once', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: ICICI_DEBIT });
    await relay.shortcut({ text: ICICI_DEBIT });
    expect(relay.msgs).toHaveLength(2); // two relay messages, different ids
    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report.summary).toMatchObject({ added: 1, duplicates: 1 });
    expect(await listTxns(ctx)).toHaveLength(1);
    expect(relay.acked).toHaveLength(2);
    expect(relay.msgs).toHaveLength(0);

    // The same text again in a later sync is still a duplicate.
    await relay.shortcut({ text: ICICI_DEBIT });
    expect((await syncRelay(ctx, relay.fetchImpl)).summary).toMatchObject({ added: 0, duplicates: 1 });
    expect(await listTxns(ctx)).toHaveLength(1);
  });

  test('Quick tag answers on a second copy of the SMS attach to the existing payment', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: UNION_DEBIT });
    const first = await syncRelay(ctx, relay.fetchImpl);
    const id = first.summary!.newTxnIds[0]!;
    expect(await getTxn(ctx, id)).toMatchObject({ forWhom: null, taggedAt: null, note: null });

    await relay.shortcut({ text: UNION_DEBIT, category: 'Food', forWhom: 'Family', note: 'TEST dinner at home' });
    const second = await syncRelay(ctx, relay.fetchImpl);
    expect(second.summary).toMatchObject({ added: 0, duplicates: 1, tagsUnattached: 0 });
    expect(second.summary!.outcomes[0]).toMatchObject({ status: 'duplicate', txnId: id });

    const t = (await getTxn(ctx, id))!;
    expect(t).toMatchObject({
      amount: 250_00,
      categoryId: 'cat_food_family',
      forWhom: 'family',
      note: 'TEST dinner at home',
      confidence: 100,
    });
    expect(t.taggedAt).not.toBeNull();
    expect(await listTxns(ctx)).toHaveLength(1);

    // Both copies arriving in the same sync: plain first, answers second.
    await relay.shortcut({ text: ICICI_DEBIT });
    await relay.shortcut({ text: ICICI_DEBIT, category: 'Food', forWhom: 'Friends', note: 'TEST team lunch' });
    const both = await syncRelay(ctx, relay.fetchImpl);
    expect(both.summary).toMatchObject({ added: 1, duplicates: 1 });
    const icici = (await listTxns(ctx)).find((x) => x.amount === 640_00)!;
    expect(icici).toMatchObject({ categoryId: 'cat_food_friends', forWhom: 'friends', note: 'TEST team lunch' });
    expect(relay.msgs).toHaveLength(0);
  });

  test('a database that cannot save leaves messages on the relay; the next sync stores them once', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: UNION_DEBIT });
    await relay.shortcut({ text: ICICI_CREDIT });

    // Every write fails (disk full, database locked): not even the Inbox error row can be kept.
    const realPrepare = ctx.raw.prepare.bind(ctx.raw);
    let failWrites = true;
    ctx.raw.prepare = ((q: string) => {
      if (failWrites && /^\s*(insert|update|delete)\b/i.test(q)) throw new Error('database or disk is full');
      return realPrepare(q);
    }) as typeof ctx.raw.prepare;

    const bad = await syncRelay(ctx, relay.fetchImpl);
    expect(bad.ok).toBe(false);
    expect(relay.log.filter((r) => r === 'POST /v1/ack')).toHaveLength(0); // nothing acked
    expect(relay.acked).toEqual([]);
    expect(relay.msgs).toHaveLength(2);
    expect(await listTxns(ctx)).toHaveLength(0);

    failWrites = false;
    const violations = requireSavedBeforeAck(ctx, relay);
    const good = await syncRelay(ctx, relay.fetchImpl);
    expect(good).toMatchObject({ ok: true, received: 2 });
    expect(good.summary).toMatchObject({ added: 2, errors: 0 });
    expect(await listTxns(ctx)).toHaveLength(2);
    expect(violations).toEqual([]);
    expect(relay.msgs).toHaveLength(0);
  });

  test('a payment that fails to save is kept in the Inbox (then acked) and can be retried', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: UNION_DEBIT, category: 'Food', forWhom: 'Self', note: 'TEST snack' });

    const realPrepare = ctx.raw.prepare.bind(ctx.raw);
    let failTxnInsert = true;
    ctx.raw.prepare = ((q: string) => {
      if (failTxnInsert && /^\s*insert\s+into\s+"transactions"/i.test(q)) throw new Error('constraint failed');
      return realPrepare(q);
    }) as typeof ctx.raw.prepare;

    const violations = requireSavedBeforeAck(ctx, relay);
    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report.summary).toMatchObject({ added: 0, errors: 1, unsaved: 0 });
    expect(report.error).toMatch(/wait in Inbox/);
    expect(await listTxns(ctx)).toHaveLength(0);
    // Kept safely (text and answers, encrypted) before the ack.
    expect(violations).toEqual([]);
    expect(relay.msgs).toHaveLength(0);
    const [row] = await listInbox(ctx, 'error');
    expect(row?.text).toBe(UNION_DEBIT);

    failTxnInsert = false;
    const retried = await retryInboxMessage(ctx, row!.id);
    expect(retried).toMatchObject({ added: 1, errors: 0 });
    const t = (await listTxns(ctx))[0]!;
    expect(t).toMatchObject({ amount: 250_00, source: 'sms', forWhom: 'self', note: 'TEST snack' });
  });

  test('a lost ack (network drop after saving) only re-delivers; nothing is stored twice', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: UNION_CREDIT });
    relay.failAckOnce();
    const first = await syncRelay(ctx, relay.fetchImpl);
    expect(first.ok).toBe(false);
    expect(first.error).toBe(new RelayError('network', 'Relay unreachable').message);
    expect(await listTxns(ctx)).toHaveLength(1); // saved
    expect(relay.msgs).toHaveLength(1); // still on the relay

    const second = await syncRelay(ctx, relay.fetchImpl);
    expect(second).toMatchObject({ ok: true, received: 1 });
    expect(second.summary).toMatchObject({ added: 0, duplicates: 1 });
    expect(await listTxns(ctx)).toHaveLength(1);
    expect(relay.msgs).toHaveLength(0);
  });

  test('a sealed message with a tampered id is dropped as corrupt, the rest still go through', async () => {
    const { ctx, relay } = await setup();
    await relay.shortcut({ text: UNION_DEBIT });
    await relay.shortcut({ text: ICICI_DEBIT });
    // Swap the ciphertexts: each is now bound (AAD) to the other's id, so both fail to open.
    const [a, b] = relay.msgs;
    [a!.ct, b!.ct] = [b!.ct, a!.ct];
    await relay.shortcut({ text: UNION_CREDIT });
    const report = await syncRelay(ctx, relay.fetchImpl);
    expect(report.ok).toBe(false);
    expect(report.error).toMatch(/could not be decrypted/);
    expect(report.summary).toMatchObject({ added: 1 });
    expect((await listTxns(ctx)).map((t) => t.amount)).toEqual([5000_00]);
    expect(relay.msgs).toHaveLength(0);
  });
});

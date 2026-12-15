import { env, SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it } from 'vitest';

import { fromB64Url, toB64Url, toHex } from '../src/b64';
import { HKDF_INFO } from '../src/crypto';
import { allowedOrigin, cleanup, LIMITS } from '../src/index';

const BASE = 'https://relay.test';
const SECRET = 'test-pairing-secret-0123456789';
const PULL_TOKEN = 'pull-token-for-tests-0123456789abcdef';

async function sha(s: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
}

async function deviceKeys() {
  const kp = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const raw = new Uint8Array((await crypto.subtle.exportKey('raw', kp.publicKey)) as ArrayBuffer);
  return { kp, pub: toB64Url(raw) };
}

async function pairDevice() {
  const { kp, pub } = await deviceKeys();
  const res = await SELF.fetch(`${BASE}/v1/pair`, {
    method: 'POST',
    headers: { 'X-Pairing-Secret': SECRET, 'Content-Type': 'application/json' },
    body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha(PULL_TOKEN) }),
  });
  expect(res.status).toBe(200);
  const { ingestToken } = (await res.json()) as { ingestToken: string };
  return { kp, pub, ingestToken };
}

function ingest(token: string, body: unknown) {
  return SELF.fetch(`${BASE}/v1/ingest`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

async function pullItems(after = '') {
  const res = await SELF.fetch(`${BASE}/v1/pull?after=${after}`, {
    headers: { Authorization: `Bearer ${PULL_TOKEN}` },
  });
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: { id: string; eph: string; iv: string; ct: string }[] }).items;
}

async function open(priv: CryptoKey, item: { id: string; eph: string; iv: string; ct: string }) {
  const ephRaw = fromB64Url(item.eph);
  const ephKey = await crypto.subtle.importKey('raw', ephRaw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: ephKey }, priv, 256);
  const hk = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const aes = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: ephRaw, info: new TextEncoder().encode(HKDF_INFO) },
    hk,
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt'],
  );
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64Url(item.iv), additionalData: new TextEncoder().encode(item.id) },
    aes,
    fromB64Url(item.ct),
  );
  return JSON.parse(new TextDecoder().decode(pt)) as { v: number; text: string; sender: string | null };
}

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM device'),
    env.DB.prepare('DELETE FROM msg'),
    env.DB.prepare('DELETE FROM rate'),
  ]);
});

describe('health and routing', () => {
  it('health is public and minimal', async () => {
    const res = await SELF.fetch(`${BASE}/v1/health`);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });
  it('unknown routes are 404', async () => {
    expect((await SELF.fetch(`${BASE}/v1/nope`)).status).toBe(404);
    expect((await SELF.fetch(`${BASE}/v1/ingest`)).status).toBe(404); // GET not allowed
  });
  it('rejects plain http on non-local hosts', async () => {
    expect((await SELF.fetch('http://relay.test/v1/health')).status).toBe(400);
  });
});

describe('pairing', () => {
  it('pairs once and only once', async () => {
    await pairDevice();
    const { pub } = await deviceKeys();
    const again = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': SECRET },
      body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha('x') }),
    });
    expect(again.status).toBe(409);
  });
  it('pairs again only with X-Replace-Device, dropping the old key, tokens and messages', async () => {
    const first = await pairDevice();
    expect((await ingest(first.ingestToken, { text: 'Rs 10 debited TEST' })).status).toBe(204);
    const { pub } = await deviceKeys();
    const res = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': SECRET, 'X-Replace-Device': '1' },
      body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha(PULL_TOKEN) }),
    });
    expect(res.status).toBe(200);
    const { ingestToken } = (await res.json()) as { ingestToken: string };
    expect(await pullItems()).toEqual([]);
    expect((await ingest(first.ingestToken, { text: 'Rs 10 debited TEST' })).status).toBe(401);
    expect((await ingest(ingestToken, { text: 'Rs 10 debited TEST' })).status).toBe(204);
    expect(await env.DB.prepare('SELECT pubkey FROM device').all()).toMatchObject({ results: [{ pubkey: pub }] });
  });
  it('replacing still needs the right pairing secret', async () => {
    await pairDevice();
    const { pub } = await deviceKeys();
    const res = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': 'wrong-secret-wrong-secret', 'X-Replace-Device': '1' },
      body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha('x') }),
    });
    expect(res.status).toBe(401);
  });
  it('limits pairing attempts per hour, so the secret cannot be guessed', async () => {
    const { pub } = await deviceKeys();
    const attempt = () =>
      SELF.fetch(`${BASE}/v1/pair`, {
        method: 'POST',
        headers: { 'X-Pairing-Secret': 'wrong-secret-wrong-secret' },
        body: JSON.stringify({ pubkey: pub, pullTokenHash: 'a'.repeat(64) }),
      });
    for (let i = 0; i < LIMITS.pairPerHour; i++) expect((await attempt()).status).toBe(401);
    expect((await attempt()).status).toBe(429);
    // Even the right secret waits until the hour is over.
    const right = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': SECRET },
      body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha(PULL_TOKEN) }),
    });
    expect(right.status).toBe(429);
  });
  it('rejects a wrong pairing secret', async () => {
    const { pub } = await deviceKeys();
    const res = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': 'wrong-secret-wrong-secret' },
      body: JSON.stringify({ pubkey: pub, pullTokenHash: await sha('x') }),
    });
    expect(res.status).toBe(401);
  });
  it('rejects a malformed public key', async () => {
    const res = await SELF.fetch(`${BASE}/v1/pair`, {
      method: 'POST',
      headers: { 'X-Pairing-Secret': SECRET },
      body: JSON.stringify({ pubkey: toB64Url(new Uint8Array(65)), pullTokenHash: await sha('x') }),
    });
    expect(res.status).toBe(400);
  });
});

describe('ingest → pull → ack', () => {
  it('stores only ciphertext that the phone can decrypt, then deletes on ack', async () => {
    const { kp, ingestToken } = await pairDevice();
    const text = 'Rs.1499.00 debited from A/c XX0042 to SNAPMINT on 06-12-26 UPI Ref TEST12345678';
    expect((await ingest(ingestToken, { text, sender: 'UNIONB', ts: '2026-12-06T09:00:00+05:30' })).status).toBe(204);

    const stored = await env.DB.prepare('SELECT * FROM msg').all<Record<string, unknown>>();
    expect(stored.results).toHaveLength(1);
    const dump = JSON.stringify(stored.results);
    for (const needle of ['debited', 'SNAPMINT', '1499', 'XX0042', 'TEST12345678', 'UNIONB'])
      expect(dump).not.toContain(needle);

    const items = await pullItems();
    expect(items).toHaveLength(1);
    const msg = await open(kp.privateKey, items[0]!);
    expect(msg).toMatchObject({ v: 1, text, sender: 'UNIONB' });

    const ack = await SELF.fetch(`${BASE}/v1/ack`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${PULL_TOKEN}` },
      body: JSON.stringify({ ids: [items[0]!.id] }),
    });
    expect(await ack.json()).toEqual({ deleted: 1 });
    expect(await pullItems()).toHaveLength(0);
  });

  it('old Shortcut payloads (text only) seal exactly the original fields', async () => {
    const { kp, ingestToken } = await pairDevice();
    expect((await ingest(ingestToken, { text: 'Rs.20 debited test' })).status).toBe(204);
    const msg = (await open(kp.privateKey, (await pullItems())[0]!)) as Record<string, unknown>;
    expect(Object.keys(msg).sort()).toEqual(['receivedAt', 'sender', 'text', 'ts', 'v']);
  });

  it('seals the optional Quick tag answers with the text, trimmed and capped', async () => {
    const { kp, ingestToken } = await pairDevice();
    const res = await ingest(ingestToken, {
      text: 'Rs.640.00 debited from A/c XX0042 to TEST CAFE UPI Ref TEST98765432',
      category: '  Food ',
      forWhom: 'Friends',
      note: `birthday treat ${'x'.repeat(400)}`,
    });
    expect(res.status).toBe(204);
    const dump = JSON.stringify((await env.DB.prepare('SELECT * FROM msg').all()).results);
    for (const needle of ['Food', 'Friends', 'birthday']) expect(dump).not.toContain(needle);
    const msg = (await open(kp.privateKey, (await pullItems())[0]!)) as Record<string, unknown>;
    expect(msg).toMatchObject({ v: 1, category: 'Food', forWhom: 'Friends' });
    expect(String(msg.note)).toMatch(/^birthday treat x+$/);
    expect(String(msg.note)).toHaveLength(LIMITS.maxNoteChars);
  });

  it('leaves out empty or non-text Quick tag fields', async () => {
    const { kp, ingestToken } = await pairDevice();
    await ingest(ingestToken, { text: 'Rs.30 debited test', category: '', forWhom: 5, note: '   ' });
    const msg = (await open(kp.privateKey, (await pullItems())[0]!)) as Record<string, unknown>;
    expect(msg).not.toHaveProperty('category');
    expect(msg).not.toHaveProperty('forWhom');
    expect(msg).not.toHaveProperty('note');
  });

  it('accepts a full-size SMS with every Quick tag field (body up to 8 KB), still capping each field', async () => {
    const { kp, ingestToken } = await pairDevice();
    // Devanagari text is 3 bytes a character: 1,000 characters plus answers is well over the old 4 KB limit.
    const text = `Rs.640 debited TEST ${'क'.repeat(LIMITS.maxTextChars - 20)}`;
    const body = JSON.stringify({ text, category: 'Food', forWhom: 'Family', note: 'ध'.repeat(500) });
    expect(new TextEncoder().encode(body).byteLength).toBeGreaterThan(4096);
    expect(new TextEncoder().encode(body).byteLength).toBeLessThanOrEqual(LIMITS.maxBodyBytes);
    expect((await ingest(ingestToken, body)).status).toBe(204);
    const msg = (await open(kp.privateKey, (await pullItems())[0]!)) as Record<string, unknown>;
    expect(msg).toMatchObject({ category: 'Food', forWhom: 'Family' });
    expect(String(msg.note)).toHaveLength(LIMITS.maxNoteChars);
  });

  it('rejects a body over the limit', async () => {
    const { ingestToken } = await pairDevice();
    const body = JSON.stringify({ text: 'Rs.1 debited test', note: 'x'.repeat(LIMITS.maxBodyBytes) });
    expect((await ingest(ingestToken, body)).status).toBe(400);
    expect(await pullItems()).toHaveLength(0);
  });

  it('keeps the payment but drops a note that looks like a PIN or OTP', async () => {
    const { kp, ingestToken } = await pairDevice();
    for (const note of ['my PIN is 0000', 'OTP 123456', 'cvv 000']) {
      expect(
        (await ingest(ingestToken, { text: `Rs.10 debited test ${note.length}`, category: 'Food', note })).status,
      ).toBe(204);
    }
    const items = await pullItems();
    expect(items).toHaveLength(3);
    for (const it of items) {
      const msg = (await open(kp.privateKey, it)) as Record<string, unknown>;
      expect(msg).toMatchObject({ category: 'Food' });
      expect(msg).not.toHaveProperty('note');
    }
    const dump = JSON.stringify((await env.DB.prepare('SELECT * FROM msg').all()).results);
    expect(dump).not.toContain('123456');
  });

  it('pull pages by id cursor in arrival order', async () => {
    const { ingestToken } = await pairDevice();
    for (let i = 0; i < 3; i++) await ingest(ingestToken, { text: `Rs.${i + 1} debited test` });
    const all = await pullItems();
    expect(all).toHaveLength(3);
    expect(await pullItems(all[0]!.id)).toHaveLength(2);
  });

  it('drops OTP / CVV / PIN messages with the same 204 and stores nothing', async () => {
    const { ingestToken } = await pairDevice();
    for (const text of [
      'Your OTP is 123456. Do not share.',
      'Use verification code 4321',
      'CVV required',
      'Your one-time password is 9',
    ]) {
      expect((await ingest(ingestToken, { text })).status).toBe(204);
    }
    expect(await pullItems()).toHaveLength(0);
  });

  it('requires the ingest token and never accepts the pull token for ingest', async () => {
    await pairDevice();
    expect((await ingest('wrong-token-wrong-token-wrong', { text: 'Rs.1 debited' })).status).toBe(401);
    expect((await ingest(PULL_TOKEN, { text: 'Rs.1 debited' })).status).toBe(401);
    const res = await SELF.fetch(`${BASE}/v1/pull`, { headers: { Authorization: 'Bearer nope-nope-nope-nope-nope' } });
    expect(res.status).toBe(401);
  });

  it('rejects unpaired relays', async () => {
    expect((await ingest('anything-anything-anything', { text: 'Rs.1 debited' })).status).toBe(401);
  });

  it('enforces body and text limits', async () => {
    const { ingestToken } = await pairDevice();
    expect((await ingest(ingestToken, { text: '' })).status).toBe(400);
    expect((await ingest(ingestToken, { text: 'x'.repeat(LIMITS.maxTextChars + 1) })).status).toBe(400);
    expect((await ingest(ingestToken, 'not json')).status).toBe(400);
    expect((await ingest(ingestToken, { text: 'a', pad: 'x'.repeat(LIMITS.maxBodyBytes) })).status).toBe(400);
    expect((await ingest(ingestToken, { nope: 1 })).status).toBe(400);
  });

  it('rate limits at 30 per minute', async () => {
    const { ingestToken } = await pairDevice();
    let last = 0;
    for (let i = 0; i < LIMITS.perMinute + 1; i++)
      last = (await ingest(ingestToken, { text: `Rs.${i} debited` })).status;
    expect(last).toBe(429);
  });

  it('ack validates ids and caps batch size', async () => {
    await pairDevice();
    const bad = await SELF.fetch(`${BASE}/v1/ack`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${PULL_TOKEN}` },
      body: JSON.stringify({ ids: ["1'; DROP TABLE msg;--"] }),
    });
    expect(bad.status).toBe(400);
    const tooMany = await SELF.fetch(`${BASE}/v1/ack`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${PULL_TOKEN}` },
      body: JSON.stringify({ ids: Array.from({ length: 201 }, () => '01ARZ3NDEKTSV4RRFFQ69G5FAV') }),
    });
    expect(tooMany.status).toBe(400);
  });

  it('purges messages past their TTL', async () => {
    const { ingestToken } = await pairDevice();
    await ingest(ingestToken, { text: 'Rs.5 debited' });
    await cleanup(env, Date.now() + LIMITS.ttlMs + 1000);
    expect(await pullItems()).toHaveLength(0);
  });
});

describe('web app CORS', () => {
  const APP = 'https://paisa-book.pages.dev';

  it('answers the preflight only for the web app origin', async () => {
    const ok = await SELF.fetch(`${BASE}/v1/pull`, {
      method: 'OPTIONS',
      headers: {
        Origin: APP,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Headers': 'authorization',
      },
    });
    expect(ok.status).toBe(204);
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    expect(ok.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
    const bad = await SELF.fetch(`${BASE}/v1/pull`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
    expect(bad.status).toBe(403);
    expect(bad.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('adds CORS headers to answers for the web app, and none for the Shortcut or other sites', async () => {
    const fromApp = await SELF.fetch(`${BASE}/v1/health`, { headers: { Origin: APP } });
    expect(fromApp.headers.get('Access-Control-Allow-Origin')).toBe(APP);
    const shortcut = await SELF.fetch(`${BASE}/v1/health`);
    expect(shortcut.headers.get('Access-Control-Allow-Origin')).toBeNull();
    const other = await SELF.fetch(`${BASE}/v1/health`, {
      headers: { Origin: 'https://paisa-book.pages.dev.evil.example' },
    });
    expect(other.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('matches exact https origins and pages.dev previews only', () => {
    const list = 'https://paisa-book.pages.dev, https://money.example.in';
    expect(allowedOrigin('https://paisa-book.pages.dev', list)).toBe('https://paisa-book.pages.dev');
    expect(allowedOrigin('https://3f2a1b.paisa-book.pages.dev', list)).toBe('https://3f2a1b.paisa-book.pages.dev');
    expect(allowedOrigin('https://money.example.in', list)).toBe('https://money.example.in');
    expect(allowedOrigin('https://x.money.example.in', list)).toBeNull();
    expect(allowedOrigin('http://paisa-book.pages.dev', list)).toBeNull();
    expect(allowedOrigin('https://evilpaisa-book.pages.dev', list)).toBeNull();
    expect(allowedOrigin('null', list)).toBeNull();
    expect(allowedOrigin(APP, undefined)).toBeNull();
  });
});

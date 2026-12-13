import { p256 } from '@noble/curves/nist.js';
import { hexToBytes } from '@noble/hashes/utils.js';

import data from '../../relay/test/vectors.json';
import { syncOnce, normaliseRelayUrl, RelayError, type FetchLike } from '../../src/relay/client';
import { generateDeviceKeyPair, openSealed, RelayDecryptError, sha256HexOf } from '../../src/relay/crypto';
import { pairWithRelay } from '../../src/relay/pair';
import { fromBase64 } from '../../src/security/base64';

describe('relay crypto: app side agrees with the Worker', () => {
  test('decrypts every shared test vector', () => {
    for (const v of data.vectors) {
      const msg = openSealed(data.devicePrivateKey, { id: v.id, eph: v.eph, iv: v.iv, ct: v.ct });
      expect(JSON.stringify(msg)).toBe(v.plaintext);
    }
  });
  test('the vector private key matches the published public key', () => {
    const pub = p256.getPublicKey(hexToBytes(data.devicePrivateKey), false);
    expect(Array.from(pub)).toEqual(Array.from(fromBase64(data.devicePublicKey)));
  });
  test('wrong id (AAD) or tampering fails', () => {
    const v = data.vectors[0]!;
    expect(() => openSealed(data.devicePrivateKey, { ...v, id: '01JTEST00000000000000000009' })).toThrow(
      RelayDecryptError,
    );
    const other = generateDeviceKeyPair();
    expect(() => openSealed(other.privateKeyHex, v)).toThrow(RelayDecryptError);
  });
  test('generated device keys are valid uncompressed P-256 points', () => {
    const k = generateDeviceKeyPair();
    const raw = fromBase64(k.publicKeyB64);
    expect(raw).toHaveLength(65);
    expect(raw[0]).toBe(4);
    expect(k.privateKeyHex).toMatch(/^[0-9a-f]{64}$/);
  });
});

function fakeRelay(items: { id: string; eph: string; iv: string; ct: string }[]) {
  const acked: string[] = [];
  const calls: string[] = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (init?.headers?.Authorization !== 'Bearer pull-token') return { ok: false, status: 401, json: async () => ({}) };
    if (url.includes('/v1/pull')) {
      const pending = items.filter((i) => !acked.includes(i.id));
      return { ok: true, status: 200, json: async () => ({ items: pending }) };
    }
    const { ids } = JSON.parse(init?.body ?? '{}') as { ids: string[] };
    acked.push(...ids);
    return { ok: true, status: 200, json: async () => ({ deleted: ids.length }) };
  };
  return { fetchImpl, acked, calls };
}

describe('relay client', () => {
  const items = data.vectors.map(({ id, eph, iv, ct }) => ({ id, eph, iv, ct }));
  const config = { url: 'https://relay.example' };

  test('pulls, decrypts, hands each message on, and acks', async () => {
    const r = fakeRelay(items);
    const seen: string[] = [];
    const res = await syncOnce(
      r.fetchImpl,
      config,
      { privateKeyHex: data.devicePrivateKey, pullToken: 'pull-token' },
      async (m) => {
        seen.push(m.text);
      },
    );
    expect(res).toEqual({ received: 3, processed: 3, corrupt: 0, failed: 0 });
    expect(seen[0]).toContain('SNAPMINT');
    expect(r.acked).toEqual(items.map((i) => i.id));
  });

  test('keeps messages the handler failed on, acks corrupt ones', async () => {
    const corrupt = { ...items[0]!, id: '01JTEST00000000000000000099' };
    const r = fakeRelay([corrupt, items[1]!]);
    const res = await syncOnce(
      r.fetchImpl,
      config,
      { privateKeyHex: data.devicePrivateKey, pullToken: 'pull-token' },
      async () => {
        throw new Error('db busy');
      },
    );
    expect(res).toMatchObject({ corrupt: 1, failed: 1, processed: 0 });
    expect(r.acked).toEqual([corrupt.id]);
  });

  test('surfaces an unauthorised relay', async () => {
    const r = fakeRelay(items);
    await expect(
      syncOnce(r.fetchImpl, config, { privateKeyHex: data.devicePrivateKey, pullToken: 'nope' }, async () => {}),
    ).rejects.toMatchObject({
      kind: 'unauthorized',
    });
  });

  test('only https relay addresses are accepted', () => {
    expect(normaliseRelayUrl(' https://paisa-book-relay.me.workers.dev/ ')).toBe(
      'https://paisa-book-relay.me.workers.dev',
    );
    expect(() => normaliseRelayUrl('http://paisa-book-relay.me.workers.dev')).toThrow(RelayError);
    expect(() => normaliseRelayUrl('not a url')).toThrow(RelayError);
  });

  test('pairing sends only the public key and the pull token hash', async () => {
    let sent: { pubkey: string; pullTokenHash: string } | null = null;
    let secretHeader = '';
    const fetchImpl: FetchLike = async (_url, init) => {
      sent = JSON.parse(init!.body!);
      secretHeader = init!.headers!['X-Pairing-Secret']!;
      return { ok: true, status: 200, json: async () => ({ ingestToken: 'ingest-token' }) };
    };
    const res = await pairWithRelay(fetchImpl, 'https://relay.example/', 'a-long-pairing-secret-value');
    expect(secretHeader).toBe('a-long-pairing-secret-value');
    expect(sent!.pubkey).toBe(res.publicKeyB64);
    expect(sent!.pullTokenHash).toBe(sha256HexOf(res.pullToken));
    expect(JSON.stringify(sent)).not.toContain(res.privateKeyHex);
    expect(res.ingestToken).toBe('ingest-token');
  });

  test('pairing explains failures', async () => {
    const mk =
      (status: number): FetchLike =>
      async () => ({ ok: status < 400, status, json: async () => ({}) });
    await expect(pairWithRelay(mk(401), 'https://r.example', 'a-long-pairing-secret')).rejects.toThrow(
      'Wrong pairing secret',
    );
    await expect(pairWithRelay(mk(409), 'https://r.example', 'a-long-pairing-secret')).rejects.toThrow(
      'already paired with a phone',
    );
    await expect(pairWithRelay(mk(409), 'https://r.example', 'a-long-pairing-secret')).rejects.toMatchObject({
      kind: 'already_paired',
    });
    await expect(pairWithRelay(mk(200), 'https://r.example', 'short')).rejects.toThrow('too short');
  });

  test('pairing again asks the relay to replace the old phone only when told to', async () => {
    const seen: Record<string, string>[] = [];
    const fetchImpl: FetchLike = async (_url, init) => {
      seen.push(init!.headers!);
      return { ok: true, status: 200, json: async () => ({ ingestToken: 't' }) };
    };
    await pairWithRelay(fetchImpl, 'https://r.example', 'a-long-pairing-secret');
    await pairWithRelay(fetchImpl, 'https://r.example', 'a-long-pairing-secret', { replace: true });
    expect(seen[0]!['X-Replace-Device']).toBeUndefined();
    expect(seen[1]!['X-Replace-Device']).toBe('1');
  });
});

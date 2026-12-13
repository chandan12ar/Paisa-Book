/**
 * App glue for Kharcha Relay: pairing state in the Keychain, sync into the ingest service, health info.
 * The only place (with pair.ts/client.ts) that touches the network.
 */
import { getSetting, setSetting, SETTING_KEYS } from '../data/repos/settings';
import { ingestMessages, type IngestSummary } from '../data/services/ingest';
import type { RepoCtx } from '../data/types';
import { deleteSecret, getSecret, KEY_NAMES, setSecret } from '../security/keys';
import { redact } from '../security/privacy';
import { RelayError, syncOnce, type FetchLike } from './client';
import { pairWithRelay } from './pair';

export interface RelayState {
  paired: boolean;
  url: string | null;
  ingestToken: string | null;
  pairedAt: string | null;
}

interface StoredConfig {
  url: string;
  ingestToken: string;
  pairedAt: string;
}

const httpFetch: FetchLike = (input, init) => fetch(input, init);

export async function loadRelayState(): Promise<RelayState> {
  const raw = await getSecret(KEY_NAMES.relayConfig);
  if (!raw) return { paired: false, url: null, ingestToken: null, pairedAt: null };
  try {
    const c = JSON.parse(raw) as StoredConfig;
    return { paired: true, url: c.url, ingestToken: c.ingestToken, pairedAt: c.pairedAt };
  } catch {
    return { paired: false, url: null, ingestToken: null, pairedAt: null };
  }
}

export async function pairRelay(url: string, pairingSecret: string, fetchImpl: FetchLike = httpFetch): Promise<RelayState> {
  const r = await pairWithRelay(fetchImpl, url, pairingSecret);
  const cfg: StoredConfig = { url: r.url, ingestToken: r.ingestToken, pairedAt: new Date().toISOString() };
  await setSecret(KEY_NAMES.relayPrivateKey, r.privateKeyHex);
  await setSecret(KEY_NAMES.relayPullToken, r.pullToken);
  await setSecret(KEY_NAMES.relayConfig, JSON.stringify(cfg));
  return { paired: true, url: cfg.url, ingestToken: cfg.ingestToken, pairedAt: cfg.pairedAt };
}

export async function unpairRelay(): Promise<void> {
  await deleteSecret(KEY_NAMES.relayPrivateKey);
  await deleteSecret(KEY_NAMES.relayPullToken);
  await deleteSecret(KEY_NAMES.relayConfig);
}

export interface RelaySyncReport {
  ok: boolean;
  received: number;
  summary: IngestSummary | null;
  error: string | null;
}

let running: Promise<RelaySyncReport> | null = null;

/** Pull everything waiting on the relay, ingest it, ack it. Safe to call often; concurrent calls share one run. */
export function syncRelay(ctx: RepoCtx, fetchImpl: FetchLike = httpFetch): Promise<RelaySyncReport> {
  if (running) return running;
  running = (async (): Promise<RelaySyncReport> => {
    const state = await loadRelayState();
    const privateKeyHex = await getSecret(KEY_NAMES.relayPrivateKey);
    const pullToken = await getSecret(KEY_NAMES.relayPullToken);
    if (!state.paired || !state.url || !privateKeyHex || !pullToken) return { ok: false, received: 0, summary: null, error: 'Not paired' };
    const merged: IngestSummary = { added: 0, merged: 0, needsReview: 0, duplicates: 0, ignored: 0, unrecognised: 0, errors: 0, outcomes: [], newTxnIds: [] };
    try {
      const res = await syncOnce(fetchImpl, { url: state.url }, { privateKeyHex, pullToken }, async (msg) => {
        const s = await ingestMessages(ctx, [{ text: msg.text, sender: msg.sender, receivedAt: msg.ts || msg.receivedAt, source: 'sms' }]);
        for (const k of ['added', 'merged', 'needsReview', 'duplicates', 'ignored', 'unrecognised', 'errors'] as const) merged[k] += s[k];
        merged.newTxnIds.push(...s.newTxnIds);
        if (s.added + s.merged + s.unrecognised + s.ignored > 0) await setSetting(ctx.db, SETTING_KEYS.relayLastMessage, msg.receivedAt || new Date().toISOString());
      });
      await setSetting(ctx.db, SETTING_KEYS.relayLastSync, new Date().toISOString());
      await setSetting(ctx.db, SETTING_KEYS.relayLastError, '');
      return { ok: true, received: res.received, summary: merged, error: null };
    } catch (e) {
      const msg = e instanceof RelayError ? e.message : 'Could not reach the relay';
      await setSetting(ctx.db, SETTING_KEYS.relayLastError, redact(msg));
      return { ok: false, received: 0, summary: merged, error: msg };
    }
  })().finally(() => {
    running = null;
  });
  return running;
}

export interface RelayHealth {
  lastSync: string | null;
  lastMessage: string | null;
  lastError: string | null;
}

export async function relayHealth(ctx: RepoCtx): Promise<RelayHealth> {
  return {
    lastSync: await getSetting(ctx.db, SETTING_KEYS.relayLastSync),
    lastMessage: await getSetting(ctx.db, SETTING_KEYS.relayLastMessage),
    lastError: (await getSetting(ctx.db, SETTING_KEYS.relayLastError)) || null,
  };
}

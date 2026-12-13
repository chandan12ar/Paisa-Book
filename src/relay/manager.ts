/**
 * App glue for Paisa Book Relay: pairing state in the Keychain, sync into the ingest service, health info.
 * The only place (with pair.ts/client.ts) that touches the network.
 */
import { parseCaptureTags } from '../core/quicktag/tags';
import { getSetting, setSetting, SETTING_KEYS } from '../data/repos/settings';
import { ingestMessages, type IngestSummary } from '../data/services/ingest';
import type { RepoCtx } from '../data/types';
import { deleteSecret, getSecret, KEY_NAMES, setSecret } from '../security/keys';
import { redact } from '../security/privacy';
import { RelayError, syncOnce, type FetchLike } from './client';
import { messageTime, syncProblem } from './report';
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

export async function pairRelay(
  url: string,
  pairingSecret: string,
  fetchImpl: FetchLike = httpFetch,
  opts: { replace?: boolean } = {},
): Promise<RelayState> {
  const r = await pairWithRelay(fetchImpl, url, pairingSecret, opts);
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
let paused = false;

/** Stop syncing (restore, wipe) and wait for a sync already running to finish. Call resumeRelaySync after. */
export async function pauseRelaySync(): Promise<void> {
  paused = true;
  if (running) await running.catch(() => undefined);
}

export function resumeRelaySync(): void {
  paused = false;
}

/** Pull everything waiting on the relay, ingest it, ack it. Safe to call often; concurrent calls share one run. */
export function syncRelay(ctx: RepoCtx, fetchImpl: FetchLike = httpFetch): Promise<RelaySyncReport> {
  if (running) return running;
  if (paused)
    return Promise.resolve({
      ok: false,
      received: 0,
      summary: null,
      error: 'Paused while your data is being replaced',
    });
  const merged: IngestSummary = {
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
  running = (async (): Promise<RelaySyncReport> => {
    try {
      const state = await loadRelayState();
      const privateKeyHex = await getSecret(KEY_NAMES.relayPrivateKey);
      const pullToken = await getSecret(KEY_NAMES.relayPullToken);
      if (!state.paired || !state.url || !privateKeyHex || !pullToken)
        return { ok: false, received: 0, summary: null, error: 'Not paired' };
      const res = await syncOnce(fetchImpl, { url: state.url }, { privateKeyHex, pullToken }, async (msg) => {
        const s = await ingestMessages(ctx, [
          {
            text: msg.text,
            sender: msg.sender,
            receivedAt: messageTime(msg.ts, msg.receivedAt),
            source: 'sms',
            tags: parseCaptureTags(msg),
          },
        ]);
        // Could not even keep it for a retry: leave it on the relay so the next sync tries again.
        if (s.unsaved > 0) throw new Error('message could not be stored');
        for (const k of [
          'added',
          'merged',
          'needsReview',
          'duplicates',
          'ignored',
          'unrecognised',
          'errors',
          'tagsUnattached',
        ] as const)
          merged[k] += s[k];
        merged.outcomes.push(...s.outcomes);
        merged.newTxnIds.push(...s.newTxnIds);
        if (s.added + s.merged + s.unrecognised + s.ignored > 0)
          await setSetting(ctx.db, SETTING_KEYS.relayLastMessage, msg.receivedAt || new Date().toISOString());
      });
      await setSetting(ctx.db, SETTING_KEYS.relayLastSync, new Date().toISOString());
      const problem = syncProblem(res.corrupt, res.failed, merged.errors);
      await setSetting(ctx.db, SETTING_KEYS.relayLastError, problem ?? '');
      return { ok: problem === null, received: res.received, summary: merged, error: problem };
    } catch (e) {
      const msg = e instanceof RelayError ? e.message : `Sync failed: ${redact(String(e)).slice(0, 120)}`;
      await setSetting(ctx.db, SETTING_KEYS.relayLastError, redact(msg)).catch(() => undefined);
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

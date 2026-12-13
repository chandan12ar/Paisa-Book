/**
 * Relay client: pull → decrypt → hand to the ingest pipeline → ack. Network is injected (fetchImpl) so the
 * whole flow is unit-tested. Called on launch, on foreground, on pull-to-refresh and every 60 s while open.
 */
import { safeLog } from '../security/privacy';
import { openSealed, RelayDecryptError, type RelayMessage, type SealedItem } from './crypto';

export interface RelayConfig {
  url: string; // https://paisa-book-relay.<subdomain>.workers.dev
}

export interface RelaySecrets {
  privateKeyHex: string;
  pullToken: string;
}

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export interface SyncResult {
  received: number;
  processed: number;
  corrupt: number;
  failed: number;
}

export class RelayError extends Error {
  constructor(
    public readonly kind: 'unauthorized' | 'network' | 'server' | 'bad_url' | 'already_paired',
    message: string,
  ) {
    super(message);
  }
}

export function normaliseRelayUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, '');
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new RelayError('bad_url', 'Not a valid address');
  }
  if (u.protocol !== 'https:') throw new RelayError('bad_url', 'The relay address must start with https://');
  return `${u.protocol}//${u.host}`;
}

async function call(fetchImpl: FetchLike, url: string, init: Parameters<FetchLike>[1]) {
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetchImpl(url, init);
  } catch {
    throw new RelayError('network', 'Relay unreachable');
  }
  if (res.status === 401) throw new RelayError('unauthorized', 'Relay rejected this phone');
  if (!res.ok) throw new RelayError('server', `Relay error ${res.status}`);
  return res;
}

export async function syncOnce(
  fetchImpl: FetchLike,
  config: RelayConfig,
  secrets: RelaySecrets,
  handle: (msg: RelayMessage, id: string) => Promise<void>,
  maxRounds = 10,
): Promise<SyncResult> {
  const result: SyncResult = { received: 0, processed: 0, corrupt: 0, failed: 0 };
  const auth = { Authorization: `Bearer ${secrets.pullToken}` };
  let after = '';
  for (let round = 0; round < maxRounds; round++) {
    const res = await call(fetchImpl, `${config.url}/v1/pull?limit=100${after ? `&after=${after}` : ''}`, {
      headers: auth,
    });
    const { items } = (await res.json()) as { items: SealedItem[] };
    if (!items.length) break;
    result.received += items.length;
    const toAck: string[] = [];
    for (const item of items) {
      try {
        await handle(openSealed(secrets.privateKeyHex, item), item.id);
        result.processed++;
        toAck.push(item.id);
      } catch (e) {
        if (e instanceof RelayDecryptError) {
          result.corrupt++;
          toAck.push(item.id); // undecryptable: drop it rather than retry forever
          safeLog('relay: corrupt message dropped');
        } else {
          result.failed++; // keep it on the relay; the next sync retries
          safeLog('relay: handler failed', String(e));
        }
      }
      after = item.id;
    }
    if (toAck.length) {
      await call(fetchImpl, `${config.url}/v1/ack`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: toAck }),
      });
    }
    if (items.length < 100) break;
  }
  return result;
}

/**
 * Pairing: the phone makes its key pair and pull token, sends only the public key and the pull token's hash,
 * and receives the ingest token (shown once, for the Shortcut). The pairing secret is not stored.
 */
import { generateDeviceKeyPair, newToken, sha256HexOf } from './crypto';
import { normaliseRelayUrl, RelayError, type FetchLike } from './client';

export interface PairResult {
  url: string;
  privateKeyHex: string;
  publicKeyB64: string;
  pullToken: string;
  ingestToken: string;
}

export async function pairWithRelay(
  fetchImpl: FetchLike,
  rawUrl: string,
  pairingSecret: string,
  opts: { replace?: boolean } = {},
): Promise<PairResult> {
  const url = normaliseRelayUrl(rawUrl);
  if (pairingSecret.trim().length < 16) throw new RelayError('unauthorized', 'Pairing secret looks too short');
  const keys = generateDeviceKeyPair();
  const pullToken = newToken();
  let res: Awaited<ReturnType<FetchLike>>;
  try {
    res = await fetchImpl(`${url}/v1/pair`, {
      method: 'POST',
      headers: {
        'X-Pairing-Secret': pairingSecret.trim(),
        'Content-Type': 'application/json',
        ...(opts.replace ? { 'X-Replace-Device': '1' } : {}),
      },
      body: JSON.stringify({ pubkey: keys.publicKeyB64, pullTokenHash: sha256HexOf(pullToken) }),
    });
  } catch {
    throw new RelayError('network', 'Could not reach the relay. Check the address and your internet.');
  }
  if (res.status === 401) throw new RelayError('unauthorized', 'Wrong pairing secret.');
  if (res.status === 409)
    throw new RelayError('already_paired', 'This relay is already paired with a phone.');
  if (!res.ok) throw new RelayError('server', `Relay error ${res.status}`);
  const { ingestToken } = (await res.json()) as { ingestToken: string };
  return { url, ...keys, pullToken, ingestToken };
}

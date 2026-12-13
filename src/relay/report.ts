/** Pure helpers for a relay sync: no network, no Keychain, so they are unit-tested in Node. */

/** The SMS time if it is a real timestamp within two days of when the relay got it; else the relay time. */
export function messageTime(ts: string | null | undefined, receivedAt: string): string {
  const got = Date.parse(receivedAt);
  const t = ts ? Date.parse(ts) : NaN;
  if (Number.isFinite(t) && (!Number.isFinite(got) || Math.abs(t - got) <= 2 * 86_400_000))
    return new Date(t).toISOString();
  return Number.isFinite(got) ? new Date(got).toISOString() : new Date().toISOString();
}

/** A plain sentence when a sync dropped, kept back or failed messages; null when all went through. */
export function syncProblem(corrupt: number, failed: number, errors: number): string | null {
  const parts: string[] = [];
  if (corrupt) parts.push(`${corrupt} could not be decrypted and were dropped (re-pair if this keeps happening)`);
  if (failed) parts.push(`${failed} could not be saved and stay on the relay for the next sync`);
  if (errors) parts.push(`${errors} failed to process and wait in Inbox to retry`);
  return parts.length ? `${parts.join('; ')}.` : null;
}

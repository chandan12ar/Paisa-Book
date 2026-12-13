/**
 * App lock on the web app: browsers can't ask for Face ID or the phone passcode here, so there is nothing to
 * check against. The phone's own lock screen is the protection. Same exports as lock.ts.
 */
import { DEFAULTS } from '../config/app';

export async function canAuthenticate(): Promise<boolean> {
  return false;
}

export async function authenticate(): Promise<boolean> {
  return true;
}

export function shouldRelock(
  backgroundedAt: number | null,
  now: number,
  timeoutSeconds: number = DEFAULTS.lockTimeoutSeconds,
): boolean {
  if (backgroundedAt == null) return false;
  return now - backgroundedAt >= timeoutSeconds * 1000;
}

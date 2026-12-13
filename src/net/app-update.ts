/**
 * Web app updates. Each web build (Vercel or Cloudflare Pages) writes /version.json with its build id, and the same id is
 * baked into the app (EXPO_PUBLIC_BUILD_ID). When the two differ, a newer build is live: the app reloads to
 * pick it up. The data lives in the browser's storage for this site, so a reload never touches it.
 */
import { parseVersion, type VersionInfo } from '../core/update/version';

export { isNewer } from '../core/update/version';

export const RUNNING_BUILD = process.env.EXPO_PUBLIC_BUILD_ID ?? 'dev';
export const RUNNING_LABEL = process.env.EXPO_PUBLIC_BUILD_LABEL ?? 'dev';

/** Reads /version.json from this site, skipping every cache. Null when offline or the file looks wrong. */
export async function fetchLiveVersion(): Promise<VersionInfo | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    return parseVersion(await res.json());
  } catch {
    return null;
  }
}

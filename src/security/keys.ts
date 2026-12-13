/**
 * Device keys: in the iOS Keychain on the phone app (WHEN_UNLOCKED_THIS_DEVICE_ONLY, never synced to iCloud),
 * in the site's own storage on the web app (see secret-store.web.ts).
 */
import { randomBytes } from '../core/ids';
import { fromBase64, toBase64 } from './base64';
import { secretStore } from './secret-store';

export const KEY_NAMES = {
  dataKey: 'paisabook.dataKey.v1',
  indexKey: 'paisabook.indexKey.v1',
  relayPrivateKey: 'paisabook.relay.priv.v1',
  relayPullToken: 'paisabook.relay.pull.v1',
  relayConfig: 'paisabook.relay.config.v1',
} as const;

async function getOrCreate32(name: string): Promise<Uint8Array> {
  const existing = await secretStore.get(name);
  if (existing) return fromBase64(existing);
  const key = randomBytes(32);
  await secretStore.set(name, toBase64(key));
  return key;
}

let cache: { dataKey: Uint8Array; indexKey: Uint8Array } | null = null;

/** Data key (field encryption) and index key (blind index), created on first launch. */
export async function loadKeys(): Promise<{ dataKey: Uint8Array; indexKey: Uint8Array }> {
  if (cache) return cache;
  cache = { dataKey: await getOrCreate32(KEY_NAMES.dataKey), indexKey: await getOrCreate32(KEY_NAMES.indexKey) };
  return cache;
}

export function cachedKeys(): { dataKey: Uint8Array; indexKey: Uint8Array } {
  if (!cache) throw new Error('Keys not loaded');
  return cache;
}

export async function getSecret(name: string): Promise<string | null> {
  return secretStore.get(name);
}

export async function setSecret(name: string, value: string): Promise<void> {
  await secretStore.set(name, value);
}

export async function deleteSecret(name: string): Promise<void> {
  await secretStore.remove(name);
}

/** After a restore: the restored rows are encrypted with the backup's keys, so they become this phone's keys. */
export async function replaceKeys(keys: { dataKey: Uint8Array; indexKey: Uint8Array }): Promise<void> {
  await secretStore.set(KEY_NAMES.dataKey, toBase64(keys.dataKey));
  await secretStore.set(KEY_NAMES.indexKey, toBase64(keys.indexKey));
  cache = { dataKey: keys.dataKey, indexKey: keys.indexKey };
}

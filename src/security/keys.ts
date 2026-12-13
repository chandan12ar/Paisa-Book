/**
 * Device keys kept in the iOS Keychain via expo-secure-store, readable only when the phone is unlocked
 * and never synced to iCloud (WHEN_UNLOCKED_THIS_DEVICE_ONLY).
 */
import * as SecureStore from 'expo-secure-store';

import { randomBytes } from '../core/ids';
import { fromBase64, toBase64 } from './base64';

const OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const KEY_NAMES = {
  dataKey: 'paisabook.dataKey.v1',
  indexKey: 'paisabook.indexKey.v1',
  relayPrivateKey: 'paisabook.relay.priv.v1',
  relayPullToken: 'paisabook.relay.pull.v1',
  relayConfig: 'paisabook.relay.config.v1',
} as const;

async function getOrCreate32(name: string): Promise<Uint8Array> {
  const existing = await SecureStore.getItemAsync(name, OPTS);
  if (existing) return fromBase64(existing);
  const key = randomBytes(32);
  await SecureStore.setItemAsync(name, toBase64(key), OPTS);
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
  return SecureStore.getItemAsync(name, OPTS);
}

export async function setSecret(name: string, value: string): Promise<void> {
  await SecureStore.setItemAsync(name, value, OPTS);
}

export async function deleteSecret(name: string): Promise<void> {
  await SecureStore.deleteItemAsync(name, OPTS);
}

/** After a restore: the restored rows are encrypted with the backup's keys, so they become this phone's keys. */
export async function replaceKeys(keys: { dataKey: Uint8Array; indexKey: Uint8Array }): Promise<void> {
  await SecureStore.setItemAsync(KEY_NAMES.dataKey, toBase64(keys.dataKey), OPTS);
  await SecureStore.setItemAsync(KEY_NAMES.indexKey, toBase64(keys.indexKey), OPTS);
  cache = { dataKey: keys.dataKey, indexKey: keys.indexKey };
}

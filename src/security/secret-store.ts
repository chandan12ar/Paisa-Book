/**
 * Where device secrets live. On the phone app: the iOS Keychain via expo-secure-store, readable only when the
 * phone is unlocked and never synced to iCloud. The web app uses secret-store.web.ts instead.
 */
import * as SecureStore from 'expo-secure-store';

const OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const secretStore = {
  get: (name: string): Promise<string | null> => SecureStore.getItemAsync(name, OPTS),
  set: (name: string, value: string): Promise<void> => SecureStore.setItemAsync(name, value, OPTS),
  remove: (name: string): Promise<void> => SecureStore.deleteItemAsync(name, OPTS),
};

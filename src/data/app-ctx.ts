/** The app's RepoCtx: the expo-sqlite database and the Keychain keys (loaded at startup). */
import { cachedKeys } from '../security/keys';
import { db } from './db';
import type { AppDb, RepoCtx } from './types';

export function appCtx(): RepoCtx {
  return { db: db as unknown as AppDb, keys: cachedKeys() };
}

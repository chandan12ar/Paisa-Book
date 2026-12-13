/**
 * App side of the relay's ECIES (CLAUDE.md §8.2). Pure TypeScript with @noble, so it runs in Hermes/Expo Go
 * and in Jest. Must agree byte-for-byte with relay/src/crypto.ts; relay/test/vectors.json proves it.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

import { randomBytes } from '../core/ids';
import { fromBase64, toBase64Url } from '../security/base64';

export const HKDF_INFO = 'paisa-book-relay-v1';

export interface SealedItem {
  id: string;
  eph: string;
  iv: string;
  ct: string;
}

export interface RelayMessage {
  v: 1;
  text: string;
  sender: string | null;
  ts: string | null;
  receivedAt: string;
  /**
   * Optional Quick tag answers from the Shortcut (added later; older relays and Shortcuts never send them).
   * Read through parseCaptureTags, never trusted as typed.
   */
  category?: unknown;
  forWhom?: unknown;
  note?: unknown;
}

export interface DeviceKeyPair {
  /** 32-byte secret key, hex (kept only in the Keychain). */
  privateKeyHex: string;
  /** Uncompressed (65-byte) public key, base64url (sent to the relay at pairing). */
  publicKeyB64: string;
}

export function generateDeviceKeyPair(): DeviceKeyPair {
  const sk = p256.utils.randomSecretKey(randomBytes(48));
  return { privateKeyHex: bytesToHex(sk), publicKeyB64: toBase64Url(p256.getPublicKey(sk, false)) };
}

export function sha256HexOf(s: string): string {
  return bytesToHex(sha256(utf8ToBytes(s)));
}

/** Random 32-byte token, base64url. */
export function newToken(): string {
  return toBase64Url(randomBytes(32));
}

export class RelayDecryptError extends Error {}

export function openSealed(privateKeyHex: string, item: SealedItem): RelayMessage {
  try {
    const ephRaw = fromBase64(item.eph);
    const shared = p256.getSharedSecret(hexToBytes(privateKeyHex), ephRaw, true).subarray(1); // x-coordinate
    const key = hkdf(sha256, shared, ephRaw, utf8ToBytes(HKDF_INFO), 32);
    const pt = gcm(key, fromBase64(item.iv), utf8ToBytes(item.id)).decrypt(fromBase64(item.ct));
    const msg = JSON.parse(new TextDecoder().decode(pt)) as RelayMessage;
    if (msg.v !== 1 || typeof msg.text !== 'string') throw new Error('shape');
    return msg;
  } catch {
    throw new RelayDecryptError('corrupt message');
  }
}

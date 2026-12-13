/**
 * Field-level encryption for sensitive text columns (section 13.2).
 * AES-256-GCM, fresh 12-byte nonce per write, AAD = "table|column|rowId".
 * Stored form: "v1:" + base64(nonce ‖ ciphertext+tag).
 * Pure TypeScript: the key is passed in, so this is unit-tested on any machine.
 */
import { gcm } from '@noble/ciphers/aes.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

import { randomBytes } from '../core/ids';
import { fromBase64, toBase64 } from './base64';

const PREFIX = 'v1:';
const NONCE_LEN = 12;

export class FieldCryptError extends Error {}

function aad(table: string, column: string, rowId: string): Uint8Array {
  return utf8ToBytes(`${table}|${column}|${rowId}`);
}

export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.startsWith(PREFIX);
}

export function encryptField(key: Uint8Array, table: string, column: string, rowId: string, plaintext: string): string {
  if (key.length !== 32) throw new FieldCryptError('Data key must be 32 bytes');
  const nonce = randomBytes(NONCE_LEN);
  const ct = gcm(key, nonce, aad(table, column, rowId)).encrypt(utf8ToBytes(plaintext));
  const out = new Uint8Array(NONCE_LEN + ct.length);
  out.set(nonce, 0);
  out.set(ct, NONCE_LEN);
  return PREFIX + toBase64(out);
}

export function decryptField(key: Uint8Array, table: string, column: string, rowId: string, stored: string): string {
  if (!isEncrypted(stored)) throw new FieldCryptError('Not an encrypted field');
  const raw = fromBase64(stored.slice(PREFIX.length));
  if (raw.length < NONCE_LEN + 16) throw new FieldCryptError('Ciphertext too short');
  const nonce = raw.subarray(0, NONCE_LEN);
  const ct = raw.subarray(NONCE_LEN);
  try {
    const pt = gcm(key, nonce, aad(table, column, rowId)).decrypt(ct);
    return new TextDecoder().decode(pt);
  } catch {
    throw new FieldCryptError('Decryption failed');
  }
}

/** Nullable helpers for columns that may be empty. */
export function encryptNullable(
  key: Uint8Array,
  t: string,
  c: string,
  id: string,
  v: string | null | undefined,
): string | null {
  return v == null || v === '' ? null : encryptField(key, t, c, id, v);
}

export function decryptNullable(
  key: Uint8Array,
  t: string,
  c: string,
  id: string,
  v: string | null | undefined,
): string | null {
  return v == null ? null : decryptField(key, t, c, id, v);
}

/** Deterministic keyed hash for exact-match lookups on encrypted values (merchant keys). */
export function blindIndex(indexKey: Uint8Array, value: string): string {
  return bytesToHex(hmac(sha256, indexKey, utf8ToBytes(value.trim().toLowerCase()))).slice(0, 32);
}

/**
 * Tolerant read: values written before encryption existed (seeded system rows such as the "Cash" account)
 * are stored plain and come back as they are; anything with the "v1:" prefix must decrypt.
 */
export function readField(
  key: Uint8Array,
  t: string,
  c: string,
  id: string,
  v: string | null | undefined,
): string | null {
  if (v == null) return null;
  return isEncrypted(v) ? decryptField(key, t, c, id, v) : v;
}

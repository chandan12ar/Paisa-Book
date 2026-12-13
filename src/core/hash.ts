import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/** Collapse whitespace and lowercase, so the same SMS hashes the same regardless of spacing. */
export function normaliseForHash(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase();
}

/** rawHash: first 32 hex chars of SHA-256 of the normalised text (section 8.6). */
export function rawHash(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(normaliseForHash(text)))).slice(0, 32);
}

export function sha256Hex(text: string): string {
  return bytesToHex(sha256(utf8ToBytes(text)));
}

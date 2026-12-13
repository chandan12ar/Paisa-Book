/**
 * ECIES to the paired phone's P-256 public key (CLAUDE.md §8.2):
 * ephemeral ECDH → 32-byte shared x → HKDF-SHA-256(salt = raw ephemeral public key, info = "paisa-book-relay-v1")
 * → AES-256-GCM (12-byte IV, AAD = message id). The relay keeps no private key, so it can't read what it stores.
 */
import { fromB64Url, toB64Url, toHex } from './b64';

export const HKDF_INFO = 'paisa-book-relay-v1';
const enc = new TextEncoder();

export interface Sealed {
  eph: string;
  iv: string;
  ct: string;
}

export async function importDevicePublicKey(pubkeyB64: string): Promise<CryptoKey> {
  const raw = fromB64Url(pubkeyB64);
  if (raw.length !== 65 || raw[0] !== 0x04) throw new Error('bad_pubkey');
  return crypto.subtle.importKey('raw', raw, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
}

/** Deterministic core, exposed for test vectors: seal with a given ephemeral key pair and IV. */
export async function sealWith(
  devicePub: CryptoKey,
  eph: CryptoKeyPair,
  iv: Uint8Array<ArrayBuffer>,
  id: string,
  plaintext: string,
): Promise<Sealed> {
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: devicePub }, eph.privateKey, 256));
  const ephRaw = new Uint8Array((await crypto.subtle.exportKey('raw', eph.publicKey)) as ArrayBuffer);
  const hkdfKey = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: ephRaw, info: enc.encode(HKDF_INFO) },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(id) }, aesKey, enc.encode(plaintext)),
  );
  return { eph: toB64Url(ephRaw), iv: toB64Url(iv), ct: toB64Url(ct) };
}

export async function seal(devicePub: CryptoKey, id: string, plaintext: string): Promise<Sealed> {
  const eph = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  return sealWith(devicePub, eph, crypto.getRandomValues(new Uint8Array(12)), id, plaintext);
}

export async function sha256Hex(s: string): Promise<string> {
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s))));
}

/** Constant-time string comparison (both sides hashed first, so lengths never leak). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i++) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

export function randomToken(bytes = 32): string {
  return toB64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

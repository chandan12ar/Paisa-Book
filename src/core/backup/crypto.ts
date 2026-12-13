/**
 * Encrypted backup envelope (CLAUDE.md §13, "Backup theft").
 * scrypt(passphrase, salt, N=2^17, r=8, p=1) → 256-bit key → XChaCha20-Poly1305.
 * The header is authenticated as associated data, so changing N, the salt or the nonce breaks the MAC.
 * The passphrase is never stored. Restore checks the MAC before anything touches the database.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

import { randomBytes } from '../ids';
import { fromBase64, toBase64 } from '../../security/base64';

export const BACKUP_MAGIC = 'paisa-book-backup';
export const BACKUP_VERSION = 1;
export const DEFAULT_LOG_N = 17;
const MIN_LOG_N = 10; // tests only; the app always writes 17
const MAX_LOG_N = 20; // refuse files that would make the phone grind for minutes

export interface BackupHeader {
  magic: typeof BACKUP_MAGIC;
  v: number;
  kdf: 'scrypt';
  logN: number;
  r: number;
  p: number;
  salt: string;
  nonce: string;
}

export type BackupErrorCode = 'not_a_backup' | 'unsupported' | 'wrong_passphrase';

export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(code);
  }
}

function headerAad(h: BackupHeader): Uint8Array {
  // Fixed key order so the AAD is stable across JSON engines.
  return utf8ToBytes([h.magic, h.v, h.kdf, h.logN, h.r, h.p, h.salt, h.nonce].join('|'));
}

async function deriveKey(passphrase: string, h: BackupHeader, onProgress?: (p: number) => void): Promise<Uint8Array> {
  return scryptAsync(utf8ToBytes(passphrase.normalize('NFKC')), fromBase64(h.salt), {
    N: 2 ** h.logN,
    r: h.r,
    p: h.p,
    dkLen: 32,
    maxmem: 2 ** 31,
    onProgress,
  });
}

export async function sealBackup(
  plaintext: Uint8Array,
  passphrase: string,
  opts: { logN?: number; onProgress?: (p: number) => void } = {},
): Promise<string> {
  const header: BackupHeader = {
    magic: BACKUP_MAGIC,
    v: BACKUP_VERSION,
    kdf: 'scrypt',
    logN: opts.logN ?? DEFAULT_LOG_N,
    r: 8,
    p: 1,
    salt: toBase64(randomBytes(16)),
    nonce: toBase64(randomBytes(24)),
  };
  const key = await deriveKey(passphrase, header, opts.onProgress);
  const ct = xchacha20poly1305(key, fromBase64(header.nonce), headerAad(header)).encrypt(plaintext);
  key.fill(0);
  return JSON.stringify({ header, ct: toBase64(ct) });
}

export function readHeader(text: string): { header: BackupHeader; ct: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new BackupError('not_a_backup');
  }
  const o = parsed as { header?: Partial<BackupHeader>; ct?: unknown };
  const h = o?.header;
  if (!h || h.magic !== BACKUP_MAGIC || typeof o.ct !== 'string') throw new BackupError('not_a_backup');
  if (h.v !== BACKUP_VERSION || h.kdf !== 'scrypt') throw new BackupError('unsupported');
  if (typeof h.logN !== 'number' || h.logN < MIN_LOG_N || h.logN > MAX_LOG_N || h.r !== 8 || h.p !== 1)
    throw new BackupError('unsupported');
  if (typeof h.salt !== 'string' || typeof h.nonce !== 'string') throw new BackupError('not_a_backup');
  return { header: h as BackupHeader, ct: o.ct };
}

export async function openBackup(
  text: string,
  passphrase: string,
  onProgress?: (p: number) => void,
): Promise<Uint8Array> {
  const { header, ct } = readHeader(text);
  const key = await deriveKey(passphrase, header, onProgress);
  try {
    return xchacha20poly1305(key, fromBase64(header.nonce), headerAad(header)).decrypt(fromBase64(ct));
  } catch {
    // A wrong passphrase and a changed file look the same to the MAC; say so honestly in the UI.
    throw new BackupError('wrong_passphrase');
  } finally {
    key.fill(0);
  }
}

/** 0 = too weak (blocked), 1 weak, 2 okay, 3 strong, 4 very strong. Length matters most. */
export function passphraseStrength(p: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  const s = p.trim();
  if (s.length < 10) return { score: 0, label: 'Too short: use at least 10 characters' };
  const classes = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(s)).length;
  const words = s.split(/\s+/).filter(Boolean).length;
  const unique = new Set(s.toLowerCase()).size;
  if (unique < 5) return { score: 1, label: 'Weak: too many repeated letters' };
  let score = 1;
  if (s.length >= 14 || words >= 3) score++;
  if (s.length >= 18 || (words >= 4 && s.length >= 16)) score++;
  if (classes >= 3 && s.length >= 12) score++;
  const capped = Math.min(4, score) as 1 | 2 | 3 | 4;
  return { score: capped, label: ['', 'Weak', 'Okay', 'Strong', 'Very strong'][capped]! };
}

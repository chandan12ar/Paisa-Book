import { randomBytes } from '../../src/core/ids';
import { fromBase64, toBase64, toBase64Url } from '../../src/security/base64';
import {
  blindIndex,
  decryptField,
  decryptNullable,
  encryptField,
  encryptNullable,
  FieldCryptError,
  isEncrypted,
} from '../../src/security/fieldcrypt';

const key = randomBytes(32);

describe('fieldcrypt (AES-256-GCM)', () => {
  test('round trip', () => {
    const c = encryptField(key, 'transactions', 'note', 'id1', 'Dinner at Mylari ₹420');
    expect(isEncrypted(c)).toBe(true);
    expect(c).not.toContain('Mylari');
    expect(decryptField(key, 'transactions', 'note', 'id1', c)).toBe('Dinner at Mylari ₹420');
  });
  test('AAD binds the value to its row and column', () => {
    const c = encryptField(key, 'transactions', 'note', 'id1', 'secret');
    expect(() => decryptField(key, 'transactions', 'note', 'id2', c)).toThrow(FieldCryptError);
    expect(() => decryptField(key, 'transactions', 'merchantRaw', 'id1', c)).toThrow(FieldCryptError);
  });
  test('tampered ciphertext fails', () => {
    const c = encryptField(key, 't', 'c', 'r', 'hello');
    const raw = fromBase64(c.slice(3));
    raw[raw.length - 1] = raw[raw.length - 1]! ^ 1;
    expect(() => decryptField(key, 't', 'c', 'r', 'v1:' + toBase64(raw))).toThrow(FieldCryptError);
  });
  test('wrong key fails', () => {
    const c = encryptField(key, 't', 'c', 'r', 'hello');
    expect(() => decryptField(randomBytes(32), 't', 'c', 'r', c)).toThrow(FieldCryptError);
  });
  test('nonce is never reused across 1,000 writes', () => {
    const nonces = new Set<string>();
    for (let i = 0; i < 1000; i++) nonces.add(encryptField(key, 't', 'c', 'r', 'x').slice(3, 19));
    expect(nonces.size).toBe(1000);
  });
  test('rejects bad keys and non-encrypted input', () => {
    expect(() => encryptField(new Uint8Array(16), 't', 'c', 'r', 'x')).toThrow(FieldCryptError);
    expect(() => decryptField(key, 't', 'c', 'r', 'plain')).toThrow(FieldCryptError);
    expect(() => decryptField(key, 't', 'c', 'r', 'v1:AAAA')).toThrow(FieldCryptError);
  });
  test('nullable helpers', () => {
    expect(encryptNullable(key, 't', 'c', 'r', null)).toBeNull();
    expect(encryptNullable(key, 't', 'c', 'r', '')).toBeNull();
    expect(decryptNullable(key, 't', 'c', 'r', null)).toBeNull();
    const c = encryptNullable(key, 't', 'c', 'r', 'v');
    expect(decryptNullable(key, 't', 'c', 'r', c)).toBe('v');
  });
  test('blind index is deterministic, keyed and case-insensitive', () => {
    const k2 = randomBytes(32);
    expect(blindIndex(key, 'swiggy@icici')).toBe(blindIndex(key, ' SWIGGY@ICICI '));
    expect(blindIndex(key, 'swiggy@icici')).not.toBe(blindIndex(k2, 'swiggy@icici'));
  });
});

describe('base64', () => {
  test('round trips all lengths', () => {
    for (let n = 0; n < 40; n++) {
      const b = randomBytes(n);
      expect(Array.from(fromBase64(toBase64(b)))).toEqual(Array.from(b));
      expect(Array.from(fromBase64(toBase64Url(b)))).toEqual(Array.from(b));
    }
  });
  test('matches Node', () => {
    const b = new Uint8Array([251, 255, 0, 1, 2]);
    expect(toBase64(b)).toBe(Buffer.from(b).toString('base64'));
    expect(toBase64Url(b)).toBe(Buffer.from(b).toString('base64url'));
  });
  test('rejects invalid characters', () => {
    expect(() => fromBase64('ab$c')).toThrow();
  });
});

describe('readField', () => {
  const { readField, encryptField } = jest.requireActual(
    '../../src/security/fieldcrypt',
  ) as typeof import('../../src/security/fieldcrypt');
  const key = new Uint8Array(32).fill(7);
  test('plain seeded values pass through, encrypted ones decrypt, null stays null', () => {
    expect(readField(key, 'accounts', 'name', 'acc_cash', 'Cash')).toBe('Cash');
    const enc = encryptField(key, 'accounts', 'name', 'a1', 'ICICI Savings');
    expect(readField(key, 'accounts', 'name', 'a1', enc)).toBe('ICICI Savings');
    expect(readField(key, 'accounts', 'name', 'a1', null)).toBeNull();
  });
});

import { rawHash, normaliseForHash, sha256Hex } from '../../src/core/hash';
import { randomBytes, ulid } from '../../src/core/ids';

describe('ids', () => {
  test('ulid is 26 Crockford chars and sortable', () => {
    const a = ulid(1_700_000_000_000);
    const b = ulid(1_700_000_000_001);
    expect(a).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(a < b).toBe(true);
  });
  test('monotonic within the same millisecond', () => {
    const ids = Array.from({ length: 50 }, () => ulid(1_800_000_000_000));
    expect([...ids].sort()).toEqual(ids);
    expect(new Set(ids).size).toBe(50);
  });
  test('randomBytes returns the requested length', () => {
    expect(randomBytes(32)).toHaveLength(32);
  });
});

describe('hash', () => {
  test('rawHash ignores case and spacing', () => {
    expect(rawHash('Rs 100  debited\n from A/c')).toBe(rawHash('rs 100 debited from a/c'));
    expect(rawHash('a')).toHaveLength(32);
    expect(normaliseForHash('  A  B ')).toBe('a b');
  });
  test('sha256 known vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

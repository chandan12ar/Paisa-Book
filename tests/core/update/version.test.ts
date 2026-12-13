import { isNewer, parseVersion } from '../../../src/core/update/version';

describe('web app update check', () => {
  it('reads a well-formed version file', () => {
    expect(parseVersion({ build: 'abc1234', label: 'v0.8.0 · abc1234' })).toEqual({
      build: 'abc1234',
      label: 'v0.8.0 · abc1234',
    });
    expect(parseVersion({ build: 'abc1234' })).toEqual({ build: 'abc1234', label: 'abc1234' });
  });

  it('ignores anything that is not a version file', () => {
    expect(parseVersion(null)).toBeNull();
    expect(parseVersion('<html>')).toBeNull();
    expect(parseVersion({ build: '' })).toBeNull();
    expect(parseVersion({ build: 42 })).toBeNull();
    expect(parseVersion({ build: 'x'.repeat(81) })).toBeNull();
  });

  it('updates only when the live build differs, and never in a dev build', () => {
    expect(isNewer('abc', { build: 'def', label: 'def' })).toBe(true);
    expect(isNewer('abc', { build: 'abc', label: 'abc' })).toBe(false);
    expect(isNewer('abc', null)).toBe(false);
    expect(isNewer('dev', { build: 'def', label: 'def' })).toBe(false);
  });
});

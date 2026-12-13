import { utf8ToBytes } from '@noble/hashes/utils.js';

import {
  BackupError,
  DEFAULT_LOG_N,
  openBackup,
  passphraseStrength,
  readHeader,
  sealBackup,
} from '../../../src/core/backup/crypto';

const PASS = 'correct horse battery staple';
const opts = { logN: 10 }; // fast for tests; the app uses 17

describe('backup crypto', () => {
  it('round-trips', async () => {
    const text = await sealBackup(utf8ToBytes('{"hello":"world"}'), PASS, opts);
    expect(new TextDecoder().decode(await openBackup(text, PASS))).toBe('{"hello":"world"}');
    expect(readHeader(text).header.logN).toBe(10);
  });

  it('defaults to scrypt N = 2^17', async () => {
    expect(DEFAULT_LOG_N).toBe(17);
  });

  it('fails with a wrong passphrase', async () => {
    const text = await sealBackup(utf8ToBytes('x'), PASS, opts);
    await expect(openBackup(text, 'wrong passphrase here')).rejects.toMatchObject({ code: 'wrong_passphrase' });
  });

  it('fails when the ciphertext is tampered', async () => {
    const text = await sealBackup(utf8ToBytes('secret ledger'), PASS, opts);
    const o = JSON.parse(text);
    const c = o.ct as string;
    o.ct = (c[5] === 'A' ? 'B' : 'A') + c.slice(1, 5) + c.slice(5);
    o.ct = c.slice(0, 5) + (c[5] === 'A' ? 'B' : 'A') + c.slice(6);
    await expect(openBackup(JSON.stringify(o), PASS)).rejects.toBeInstanceOf(BackupError);
  });

  it('fails when the header is tampered (authenticated as AAD)', async () => {
    const text = await sealBackup(utf8ToBytes('secret ledger'), PASS, opts);
    const o = JSON.parse(text);
    o.header.logN = 11;
    await expect(openBackup(JSON.stringify(o), PASS)).rejects.toMatchObject({ code: 'wrong_passphrase' });
  });

  it('rejects junk and absurd cost settings', async () => {
    await expect(openBackup('not json', PASS)).rejects.toMatchObject({ code: 'not_a_backup' });
    await expect(openBackup('{"header":{"magic":"x"},"ct":""}', PASS)).rejects.toMatchObject({ code: 'not_a_backup' });
    const text = await sealBackup(utf8ToBytes('x'), PASS, opts);
    const o = JSON.parse(text);
    o.header.logN = 30;
    await expect(openBackup(JSON.stringify(o), PASS)).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('rates passphrases', () => {
    expect(passphraseStrength('short').score).toBe(0);
    expect(passphraseStrength('aaaaaaaaaaaa').score).toBe(1);
    expect(passphraseStrength(PASS).score).toBeGreaterThanOrEqual(3);
  });
});

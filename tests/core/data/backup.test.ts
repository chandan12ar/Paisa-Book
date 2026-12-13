import { utf8ToBytes } from '@noble/hashes/utils.js';

import { openBackup, sealBackup } from '../../../src/core/backup/crypto';
import { snapshotCounts } from '../../../src/core/backup/format';
import { createAccount } from '../../../src/data/repos/accounts';
import { findOrCreateMerchant } from '../../../src/data/repos/merchants';
import { setJson } from '../../../src/data/repos/settings';
import { getTxn, insertTxn, listTxns } from '../../../src/data/repos/transactions';
import { applySnapshot, exportSnapshot } from '../../../src/data/services/backup';
import { wipeAllData } from '../../../src/data/services/wipe';
import { makeTestCtx } from './testdb';

describe('backup snapshot', () => {
  it('exports, seals, opens and restores into a fresh phone with the same data', async () => {
    const a = await makeTestCtx();
    const acc = await createAccount(a, { name: 'Salary', bank: 'unionbank', last4: '0003', type: 'savings' });
    const { merchant } = await findOrCreateMerchant(a, 'vpa:test0002@ybl', 'Chai Point', null);
    const id = await insertTxn(a, {
      date: '2026-12-02',
      amount: 4500,
      direction: 'debit',
      kind: 'expense',
      source: 'manual',
      merchantId: merchant.id,
      accountId: acc,
      note: 'TEST chai',
      categoryId: 'cat_food_self',
    });
    await setJson(a.db, 'relay_url', 'https://example.invalid');

    const snap = await exportSnapshot(a, new Date('2026-12-13T00:00:00Z'));
    expect(snapshotCounts(snap).transactions).toBe(1);
    expect(JSON.stringify(snap)).not.toContain('TEST chai'); // notes stay field-encrypted inside
    expect(snap.tables.settings.some((r) => r.key === 'relay_url')).toBe(false);

    const sealed = await sealBackup(utf8ToBytes(JSON.stringify(snap)), 'a long test passphrase', { logN: 10 });
    const opened = JSON.parse(new TextDecoder().decode(await openBackup(sealed, 'a long test passphrase')));

    const b = await makeTestCtx(); // different random keys
    await insertTxn(b, { date: '2026-01-01', amount: 1, direction: 'debit', kind: 'expense', source: 'manual' });
    const keys = await applySnapshot(b, opened);
    const restored = { db: b.db, keys };
    const t = (await getTxn(restored, id))!;
    expect(t.note).toBe('TEST chai');
    expect(t.merchantName).toBe('Chai Point');
    expect((await listTxns(restored)).length).toBe(1);
    // blind index still works with the restored keys
    expect((await findOrCreateMerchant(restored, 'vpa:test0002@ybl', 'x', null)).created).toBe(false);
  });

  it('rejects a malformed snapshot without touching data', async () => {
    const b = await makeTestCtx();
    await insertTxn(b, { date: '2026-01-01', amount: 1, direction: 'debit', kind: 'expense', source: 'manual' });
    await expect(applySnapshot(b, { app: 'paisa-book', v: 1 })).rejects.toThrow();
    expect((await listTxns(b)).length).toBe(1);
  });
});

describe('delete all data', () => {
  it('empties the ledger and restores built-in categories', async () => {
    const ctx = await makeTestCtx();
    await insertTxn(ctx, { date: '2026-01-01', amount: 1, direction: 'debit', kind: 'expense', source: 'manual' });
    await wipeAllData(ctx);
    expect((await listTxns(ctx)).length).toBe(0);
    const snap = await exportSnapshot(ctx);
    expect(snap.tables.categories.length).toBeGreaterThan(5);
    expect(snap.tables.accounts.map((a) => a.id)).toEqual(['acc_cash']);
  });
});

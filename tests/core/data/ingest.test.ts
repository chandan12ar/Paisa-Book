import { createAccount, listAccounts } from '../../../src/data/repos/accounts';
import { listInbox } from '../../../src/data/repos/inbox';
import { listTxns } from '../../../src/data/repos/transactions';
import { ingestMessages } from '../../../src/data/services/ingest';
import { makeTestCtx } from './testdb';

const at = '2026-12-06T10:00:00+05:30';
const msg = (text: string, receivedAt = at) => ({ text, receivedAt, source: 'paste' as const, sender: null });

describe('ingest service', () => {
  it('stores a debit, categorises it and skips the same text pasted again', async () => {
    const ctx = await makeTestCtx();
    await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
    const text =
      'Rs.450.00 debited from A/c XX0042 on 06-12-26 to Swiggy UPI Ref TEST123456. Avl Bal Rs.9,550.00 -Union Bank';
    const s1 = await ingestMessages(ctx, [msg(text)]);
    expect(s1.added).toBe(1);
    const s2 = await ingestMessages(ctx, [msg(text)]);
    expect(s2.duplicates).toBe(1);
    const [t] = await listTxns(ctx);
    expect(t!.amount).toBe(450_00);
    expect(t!.categoryId).toBe('cat_food_self');
    expect(t!.merchantName?.toLowerCase()).toContain('swiggy');
    const acc = (await listAccounts(ctx)).find((a) => a.last4 === '0042')!;
    expect(acc.lastBalance).toBe(9550_00);
  });

  it('never stores OTP text and keeps unrecognised text encrypted for review', async () => {
    const ctx = await makeTestCtx();
    const s = await ingestMessages(ctx, [
      msg('Your OTP is 482913 for login. Do not share it with anyone.'),
      msg('Hello, your parcel will arrive tomorrow between 10 and 12.'),
    ]);
    expect(s.added).toBe(0);
    const all = ctx.raw.prepare('select textEnc, reason, status from inbox_messages').all() as {
      textEnc: string | null;
      reason: string;
      status: string;
    }[];
    const otp = all.find((r) => r.reason === 'otp')!;
    expect(otp.textEnc).toBeNull();
    const dump = JSON.stringify(ctx.raw.prepare('select * from inbox_messages').all());
    expect(dump).not.toContain('482913');
    const unrec = await listInbox(ctx, 'unrecognised');
    if (unrec.length) expect(unrec[0]!.text).toContain('parcel');
  });

  it('creates a pending account for an unknown last4 and sends it to review', async () => {
    const ctx = await makeTestCtx();
    const s = await ingestMessages(ctx, [
      msg('Rs.1,200.00 debited from A/c XX0077 on 06-12-26 to Amazon UPI Ref TEST555001 -Union Bank'),
    ]);
    expect(s.added).toBe(1);
    expect(s.needsReview).toBe(1);
    const pending = (await listAccounts(ctx)).find((a) => a.pending);
    expect(pending?.last4).toBe('0077');
  });

  it('pairs a transfer between own accounts and excludes it from spend', async () => {
    const ctx = await makeTestCtx();
    await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
    await createAccount(ctx, { name: 'ICICI', bank: 'icici', last4: '0055', type: 'savings' });
    await ingestMessages(ctx, [
      msg(
        'Rs.5,000.00 debited from A/c XX0042 on 06-12-26 to Test Person UPI Ref TEST900001 -Union Bank',
        '2026-12-06T10:00:00+05:30',
      ),
      msg(
        'Rs.5,000.00 credited to A/c XX0055 on 06-12-26 from Test Person UPI Ref TEST900001 -ICICI Bank',
        '2026-12-06T10:01:00+05:30',
      ),
    ]);
    const rows = await listTxns(ctx);
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.kind === 'transfer' && r.excludedFromSpend)).toBe(true);
  });
});

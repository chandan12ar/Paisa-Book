import { createAccount, setBalance } from '../../../src/data/repos/accounts';
import { findOrCreateMerchant } from '../../../src/data/repos/merchants';
import { createObligation, listInstalments } from '../../../src/data/repos/obligations';
import { getTxn, insertTxn } from '../../../src/data/repos/transactions';
import { emiOverview, matchTxnToEmi, refreshSchedules, unlinkTxn } from '../../../src/data/services/emi';
import { makeTestCtx } from './testdb';

async function setup() {
  const ctx = await makeTestCtx();
  const acc = await createAccount(ctx, { name: 'Salary', bank: 'unionbank', last4: '0002', type: 'savings' });
  const obl = await createObligation(ctx, {
    type: 'emi',
    name: 'Snapmint',
    lender: 'Snapmint Financial',
    amount: 149900,
    dueDay: 3,
    debitAccountId: acc,
    mandate: 'nach',
    startDate: '2026-10-01',
    endDate: null,
    totalInstalments: 6,
    principal: null,
    ratePct: null,
    matchKeywords: [],
    remindDays: [3, 1, 0],
    graceDays: 2,
  });
  const { merchant } = await findOrCreateMerchant(ctx, 'snapmint', 'Snapmint Financial', false);
  return { ctx, acc, obl, merchantId: merchant.id };
}

describe('EMI service', () => {
  it('builds the schedule idempotently and marks past ones missed', async () => {
    const { ctx, obl } = await setup();
    expect((await refreshSchedules(ctx, '2026-12-13')).created).toBe(6);
    expect((await refreshSchedules(ctx, '2026-12-13')).created).toBe(0);
    const insts = await listInstalments(ctx, { obligationIds: [obl] });
    expect(insts.map((i) => i.status)).toEqual(['missed', 'missed', 'missed', 'upcoming', 'upcoming', 'upcoming']);
  });

  it('a simulated NACH debit marks it paid; a second debit → double debit; unlink reopens', async () => {
    const { ctx, acc, obl, merchantId } = await setup();
    await refreshSchedules(ctx, '2026-12-01');
    const base = {
      date: '2026-12-03',
      amount: 149900,
      direction: 'debit' as const,
      kind: 'expense' as const,
      accountId: acc,
      merchantId,
      source: 'sms' as const,
    };
    const upi = await insertTxn(ctx, { ...base, time: '12:37', payMethod: 'upi' });
    expect(await matchTxnToEmi(ctx, upi)).toBe('paid');
    expect((await getTxn(ctx, upi))!.kind).toBe('emi');
    const nach = await insertTxn(ctx, { ...base, time: '15:18', payMethod: 'nach' });
    expect(await matchTxnToEmi(ctx, nach)).toBe('double');
    const dec = (await listInstalments(ctx, { obligationIds: [obl], from: '2026-12-01', to: '2026-12-31' }))[0]!;
    expect(dec.status).toBe('double_debited');
    expect(dec.paidTxnIds).toEqual([upi, nach]);
    const ov = await emiOverview(ctx, '2026-12-13');
    expect(ov.alerts.map((a) => a.instalment.status)).toContain('double_debited');
    await unlinkTxn(ctx, nach);
    expect(
      (await listInstalments(ctx, { obligationIds: [obl], from: '2026-12-01', to: '2026-12-31' }))[0]!.status,
    ).toBe('paid');
    expect((await getTxn(ctx, nach))!.emiInstalmentId).toBeNull();
  });

  it('shows the shortfall from the SMS balance', async () => {
    const { ctx, acc } = await setup();
    await refreshSchedules(ctx, '2026-12-28');
    await setBalance(ctx, acc, 100000, '2026-12-28T05:00:00Z');
    const ov = await emiOverview(ctx, '2026-12-28');
    expect(ov.needs[0]).toMatchObject({ accountId: acc, required: 149900, short: 49900, status: 'short' });
    expect(ov.next?.instalment.dueDate).toBe('2027-01-03');
  });
});

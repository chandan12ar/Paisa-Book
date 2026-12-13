/**
 * Regressions for the v0.4.x code, silent-failure and design reviews: each test pins one finding.
 */
import { monthInsights, type InsightTxn } from '../../../src/core/insights/compute';
import { wallet } from '../../../src/core/budget/wallet';
import { scoreMatch } from '../../../src/core/emi/match';
import { createAccount } from '../../../src/data/repos/accounts';
import { loadBayes, saveBayes } from '../../../src/data/repos/bayes-store';
import { listInbox } from '../../../src/data/repos/inbox';
import {
  createObligation,
  getObligation,
  listInstalments,
  resetFutureInstalments,
  updateObligation,
} from '../../../src/data/repos/obligations';
import { getSetting, setSetting, SETTING_KEYS } from '../../../src/data/repos/settings';
import { countsAsSpend, listTxns, spendPolicy } from '../../../src/data/repos/transactions';
import { refreshSchedules } from '../../../src/data/services/emi';
import { ingestMessages, registerAfterInsert } from '../../../src/data/services/ingest';
import { messageTime, syncProblem } from '../../../src/relay/report';
import { train, emptyModel } from '../../../src/core/categorise/bayes';
import { makeTestCtx } from './testdb';

const at = '2026-12-06T10:00:00+05:30';
const SMS =
  'Rs.450.00 debited from A/c XX0042 on 06-12-26 to Swiggy UPI Ref TEST777001. Avl Bal Rs.9,550.00 -Union Bank';

describe('ingest failures are kept for a retry, never lost', () => {
  it('keeps the encrypted text of a failed message and a retry adds it (not a duplicate)', async () => {
    const ctx = await makeTestCtx();
    await createAccount(ctx, { name: 'Union', bank: 'unionbank', last4: '0042', type: 'savings' });
    const off = registerAfterInsert(async () => {
      throw new Error('disk I/O error');
    });
    const s1 = await ingestMessages(ctx, [{ text: SMS, receivedAt: at, source: 'sms' }]);
    off();
    expect(s1.errors).toBe(1);
    expect(s1.unsaved).toBe(0);
    expect(await listTxns(ctx)).toHaveLength(0); // the failed attempt rolled back
    const failed = await listInbox(ctx, 'error');
    expect(failed).toHaveLength(1);
    expect(failed[0]!.text).toBe(SMS);
    const raw = ctx.raw.prepare("SELECT textEnc AS t FROM inbox_messages WHERE status = 'error'").get() as {
      t: string;
    };
    expect(raw.t.startsWith('v1:')).toBe(true);

    const s2 = await ingestMessages(ctx, [{ text: SMS, receivedAt: at, source: 'sms' }]);
    expect(s2.added).toBe(1);
    expect(s2.duplicates).toBe(0);
    expect(await listInbox(ctx, 'error')).toHaveLength(0);
  });
});

describe('private text stays encrypted at rest', () => {
  it('stores the learned category model encrypted and refuses to overwrite one it cannot read', async () => {
    const ctx = await makeTestCtx();
    const m = emptyModel();
    train(
      m,
      { merchant: 'ramesh corner', vpa: 'ramesh.k', note: 'dinner', amount: 25000, date: '2026-12-06' },
      'cat_food_self',
    );
    await saveBayes(ctx, m);
    const raw = await getSetting(ctx.db, SETTING_KEYS.bayes);
    expect(raw!.startsWith('v1:')).toBe(true);
    expect(raw).not.toContain('ramesh');
    expect((await loadBayes(ctx)).model.docs.cat_food_self).toBe(1);

    await setSetting(ctx.db, SETTING_KEYS.bayes, 'v1:not-really');
    const broken = await loadBayes(ctx);
    expect(broken.ok).toBe(false);
  });

  it('encrypts the lender and match words of an EMI', async () => {
    const ctx = await makeTestCtx();
    const id = await createObligation(ctx, {
      type: 'emi',
      name: 'Phone EMI',
      lender: 'Bajaj Finserv',
      amount: 250000,
      dueDay: 5,
      debitAccountId: null,
      mandate: 'nach',
      startDate: '2026-11-01',
      endDate: null,
      totalInstalments: 12,
      principal: null,
      ratePct: null,
      matchKeywords: ['bajaj'],
      remindDays: [3, 1, 0],
      graceDays: 2,
    });
    const row = ctx.raw.prepare('SELECT lender, matchKeywords AS k FROM obligations WHERE id = ?').get(id) as {
      lender: string;
      k: string;
    };
    expect(row.lender.startsWith('v1:')).toBe(true);
    expect(row.k).not.toContain('bajaj');
    const o = await getObligation(ctx, id);
    expect(o!.lender).toBe('Bajaj Finserv');
    expect(o!.matchKeywords).toEqual(['bajaj']);
  });
});

describe('EMI maths', () => {
  afterEach(() => {
    spendPolicy.countEmis = false;
  });

  it('EMI debits are not category spending unless the setting is on', () => {
    const emi = { direction: 'debit' as const, kind: 'emi' as const, excludedFromSpend: false, deletedAt: null };
    expect(countsAsSpend(emi)).toBe(false);
    spendPolicy.countEmis = true;
    expect(countsAsSpend(emi)).toBe(true);
  });

  it('changing the due day rebuilds the unpaid schedule instead of adding a second one', async () => {
    const ctx = await makeTestCtx();
    const base = {
      type: 'emi' as const,
      name: 'Car',
      lender: 'HDFC',
      amount: 500000,
      dueDay: 5,
      debitAccountId: null,
      mandate: 'nach' as const,
      startDate: '2026-12-01',
      endDate: null,
      totalInstalments: 6,
      principal: null,
      ratePct: null,
      matchKeywords: [],
      remindDays: [3, 1, 0],
      graceDays: 2,
    };
    const id = await createObligation(ctx, base);
    await refreshSchedules(ctx, '2026-12-01');
    await updateObligation(ctx, id, { ...base, dueDay: 10 });
    await resetFutureInstalments(ctx, id, '2026-12-01');
    await refreshSchedules(ctx, '2026-12-01');
    const insts = await listInstalments(ctx, { obligationIds: [id] });
    expect(insts).toHaveLength(6);
    expect(insts.every((i) => i.dueDate.endsWith('-10'))).toBe(true);
  });

  it('UPI AutoPay debits get the AutoPay channel bonus', () => {
    const o = {
      id: 'o',
      name: 'Netflix',
      lender: null,
      amount: 64900,
      dueDay: 8,
      debitAccountId: null,
      mandate: 'upi_autopay' as const,
      matchKeywords: ['zzz'],
    } as Parameters<typeof scoreMatch>[1];
    const i = {
      id: 'i',
      obligationId: 'o',
      dueDate: '2026-12-08',
      amount: null,
      status: 'upcoming' as const,
      paidTxnIds: [],
    };
    const d = {
      id: 't',
      date: '2026-12-08',
      amount: 64900,
      accountId: null,
      payMethod: 'upi',
      text: 'mandate debit',
    } as Parameters<typeof scoreMatch>[0];
    expect(scoreMatch(d, o, i)).toBe(65);
  });
});

describe('insights and budget', () => {
  const row = (p: Partial<InsightTxn>): InsightTxn => ({
    date: '2026-12-05',
    amount: 0,
    direction: 'debit',
    kind: 'expense',
    categoryId: 'cat_shopping',
    merchantId: null,
    merchantName: null,
    isPerson: false,
    spend: true,
    ...p,
  });

  it('a refund lowers spending in its category instead of counting as earned', () => {
    const ins = monthInsights(
      [
        row({ date: '2026-12-10', amount: 200000, direction: 'credit', kind: 'refund', spend: false }),
        row({ amount: 500000 }),
        row({ amount: 300000, direction: 'credit', kind: 'income', categoryId: 'cat_income', spend: false }),
      ],
      '2026-12',
    );
    expect(ins.spent).toBe(300000);
    expect(ins.earned).toBe(300000);
    expect(ins.byCategory.find((c) => c.key === 'cat_shopping')!.amount).toBe(300000);
  });

  it('carry-over ignores months before it was turned on', () => {
    const budgets = [{ month: 'default', amount: 3000000, rollover: true }];
    const spent = new Map([
      ['2026-09', 2000000],
      ['2026-10', 2000000],
      ['2026-11', 2500000],
    ]);
    expect(wallet(budgets, spent, '2026-12').carried).toBe(2500000);
    expect(wallet(budgets, spent, '2026-12', '2026-11').carried).toBe(500000);
  });
});

describe('relay sync report', () => {
  it('uses the SMS time only when it is a real time near the relay time', () => {
    expect(messageTime('2026-12-06T10:00:00+05:30', '2026-12-06T04:31:00Z')).toBe('2026-12-06T04:30:00.000Z');
    expect(messageTime('6 Dec, 10 am', '2026-12-06T04:31:00Z')).toBe('2026-12-06T04:31:00.000Z');
    expect(messageTime('2020-01-01T00:00:00Z', '2026-12-06T04:31:00Z')).toBe('2026-12-06T04:31:00.000Z');
  });

  it('says what went wrong instead of reporting a clean sync', () => {
    expect(syncProblem(0, 0, 0)).toBeNull();
    expect(syncProblem(1, 2, 0)).toMatch(/1 could not be decrypted.*2 could not be saved/);
  });
});

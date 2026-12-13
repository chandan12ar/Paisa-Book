import { detectRecurring, type HistoryDebit } from '../../../src/core/emi/detect';
import { amortise, emiFor, payoffSummary, prepaySaving } from '../../../src/core/emi/payoff';
import { accountNeeds, nextSalaryDate } from '../../../src/core/emi/shortfall';

describe('payoff', () => {
  // Known table: ₹1,00,000 at 12% a year for 12 months → EMI ₹8,884.88, total interest ₹6,618.55
  it('matches a known amortisation table', () => {
    const emi = emiFor(10000000, 1200, 12);
    expect(emi).toBe(888488);
    const rows = amortise(10000000, 1200, emi);
    expect(rows).toHaveLength(12);
    expect(rows[0]).toEqual({ n: 1, interest: 100000, principal: 788488, balance: 9211512 });
    expect(Math.abs(rows.reduce((s, r) => s + r.interest, 0) - 661855)).toBeLessThanOrEqual(5);
    expect(rows.at(-1)!.balance).toBe(0);
  });
  it('summarises after some EMIs and without loan details', () => {
    const s = payoffSummary({ principal: 10000000, ratePct: 1200, amount: 888488, totalInstalments: 12 }, 6)!;
    expect(s.monthsLeft).toBe(6);
    expect(s.outstanding).toBeGreaterThan(5000000);
    expect(payoffSummary({ principal: null, ratePct: null, amount: 149900, totalInstalments: 6 }, 2)).toEqual({
      outstanding: 599600,
      interestLeft: 0,
      monthsLeft: 4,
    });
  });
  it('prepaying saves interest and months', () => {
    const r = prepaySaving(10000000, 1200, 888488, 3, 2000000);
    expect(r.monthsSaved).toBe(2);
    expect(r.interestSaved).toBeGreaterThan(0);
  });
});

describe('shortfall', () => {
  it('finds next salary and the per-account need', () => {
    expect(nextSalaryDate([{ expectedDay: 1 }], '2026-12-13')).toBe('2027-01-01');
    expect(nextSalaryDate([], '2026-12-13')).toBeNull();
    const needs = accountNeeds(
      [
        {
          obligationId: 'a',
          name: 'Snapmint',
          accountId: 'u',
          dueDate: '2026-12-15',
          amount: 149900,
          status: 'upcoming',
        },
        { obligationId: 'b', name: 'Bajaj', accountId: 'u', dueDate: '2026-12-20', amount: 234000, status: 'upcoming' },
        { obligationId: 'c', name: 'Paid', accountId: 'u', dueDate: '2026-12-14', amount: 50000, status: 'paid' },
        { obligationId: 'd', name: 'Later', accountId: 'u', dueDate: '2027-01-05', amount: 50000, status: 'upcoming' },
        { obligationId: 'e', name: 'ICICI', accountId: 'i', dueDate: '2026-12-16', amount: 10000, status: 'due' },
      ],
      [
        { id: 'u', label: 'Union ••0002', lastBalance: 300000, lastBalanceAt: '2026-12-13T05:00:00Z' },
        { id: 'i', label: 'ICICI ••0042', lastBalance: null, lastBalanceAt: null },
      ],
      '2026-12-13',
      '2027-01-01',
    );
    expect(needs[0]).toMatchObject({
      accountId: 'u',
      required: 383900,
      short: 83900,
      status: 'short',
      firstDue: '2026-12-15',
    });
    expect(needs[1]).toMatchObject({ accountId: 'i', status: 'unknown' });
  });
});

describe('detect recurring', () => {
  const d = (id: string, date: string, amount: number, payMethod = 'nach', merchantKey = 'bajaj'): HistoryDebit => ({
    id,
    date,
    amount,
    payMethod,
    accountId: 'acc',
    merchantKey,
    merchantName: merchantKey === 'bajaj' ? 'Bajaj Finance' : 'Netflix',
    emiInstalmentId: null,
  });
  it('suggests an EMI after two consecutive NACH months within 2%', () => {
    const r = detectRecurring([d('1', '2026-10-05', 234000), d('2', '2026-11-05', 235000)], new Set());
    expect(r.suggestions).toEqual([
      expect.objectContaining({ type: 'emi', name: 'Bajaj Finance', dueDay: 5, mandate: 'nach', seen: 2 }),
    ]);
  });
  it('skips known merchants and one-offs', () => {
    expect(
      detectRecurring([d('1', '2026-10-05', 234000), d('2', '2026-11-05', 234000)], new Set(['bajaj'])).suggestions,
    ).toEqual([]);
    expect(
      detectRecurring([d('1', '2026-10-05', 234000), d('2', '2026-12-05', 234000)], new Set()).suggestions,
    ).toEqual([]);
  });
  it('spots subscriptions and price rises over 5%', () => {
    const r = detectRecurring(
      [
        d('1', '2026-09-10', 49900, 'card', 'netflix'),
        d('2', '2026-10-10', 49900, 'card', 'netflix'),
        d('3', '2026-11-10', 64900, 'card', 'netflix'),
      ],
      new Set(),
    );
    expect(r.suggestions[0]).toMatchObject({ type: 'subscription', amount: 49900 });
    expect(r.priceChanges).toEqual([expect.objectContaining({ from: 49900, to: 64900 })]);
  });
});

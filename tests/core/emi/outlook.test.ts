import { dueInMonth, isLoan, lastMonth, loanProgress, monthlyOutflow, yearlyCost } from '../../../src/core/emi/outlook';
import { obl } from './fixtures';

describe('lastMonth', () => {
  test('from the number of EMIs', () => {
    expect(lastMonth(obl({ startDate: '2026-10-01', totalInstalments: 6 }))).toBe('2027-03');
  });
  test('from the end date; an end before the due day means the month before', () => {
    expect(lastMonth(obl({ totalInstalments: null, endDate: '2028-03-31', dueDay: 5 }))).toBe('2028-03');
    expect(lastMonth(obl({ totalInstalments: null, endDate: '2028-03-02', dueDay: 5 }))).toBe('2028-02');
  });
  test('the earlier of the two wins', () => {
    expect(lastMonth(obl({ totalInstalments: 6, endDate: '2026-12-31' }))).toBe('2026-12');
  });
  test('no end', () => {
    expect(lastMonth(obl({ totalInstalments: null, endDate: null }))).toBeNull();
  });
});

describe('dueInMonth', () => {
  const o = obl({ startDate: '2026-10-01', totalInstalments: 6 });
  test('inside, before and after the schedule', () => {
    expect(dueInMonth(o, '2026-09')).toBe(false);
    expect(dueInMonth(o, '2026-10')).toBe(true);
    expect(dueInMonth(o, '2027-03')).toBe(true);
    expect(dueInMonth(o, '2027-04')).toBe(false);
  });
  test('open-ended runs on', () => {
    expect(dueInMonth(obl({ totalInstalments: null }), '2040-01')).toBe(true);
  });
});

describe('loanProgress', () => {
  test('x of y paid, amount left and end month without loan terms', () => {
    const p = loanProgress(obl({ amount: 149900, totalInstalments: 6 }), 2);
    expect(p).toEqual({
      paid: 2,
      total: 6,
      fraction: 2 / 6,
      amountLeft: 4 * 149900,
      monthsLeft: 4,
      endMonth: '2027-03',
    });
  });

  test('outstanding principal when the loan amount and rate are known', () => {
    const p = loanProgress(
      obl({ amount: 234000, principal: 5000000, ratePct: 1200, totalInstalments: 24, startDate: '2026-01-05' }),
      0,
    );
    expect(p.amountLeft).toBe(5000000);
    expect(p.total).toBe(24);
    expect(p.endMonth).toBe('2027-12');
  });

  test('length from the end date when the count is not set', () => {
    const p = loanProgress(obl({ totalInstalments: null, startDate: '2026-01-01', endDate: '2026-12-31' }), 3);
    expect(p.total).toBe(12);
    expect(p.monthsLeft).toBe(9);
  });

  test('no end: no fraction, nothing left to compute', () => {
    const p = loanProgress(obl({ totalInstalments: null, endDate: null }), 3);
    expect(p).toEqual(
      expect.objectContaining({ total: null, fraction: null, amountLeft: null, monthsLeft: null, endMonth: null }),
    );
  });

  test('never more than complete', () => {
    expect(loanProgress(obl({ totalInstalments: 6 }), 9).fraction).toBe(1);
  });
});

describe('monthlyOutflow', () => {
  const bike = obl({ id: 'bike', amount: 234000, startDate: '2026-06-05', totalInstalments: 10 }); // ends 2027-03
  const phone = obl({ id: 'phone', amount: 149900, startDate: '2026-12-03', totalInstalments: 3 }); // ends 2027-02
  const varies = obl({ id: 'card', type: 'credit_card', amount: null, totalInstalments: null });
  const paused = obl({ id: 'old', amount: 999900, active: false });

  test('twelve months, totals drop as loans finish, and finishes are marked', () => {
    const m = monthlyOutflow([bike, phone, varies, paused], '2026-12');
    expect(m).toHaveLength(12);
    expect(m[0]).toEqual({ month: '2026-12', total: 234000 + 149900, finishing: [] });
    expect(m[2]).toEqual({ month: '2027-02', total: 234000 + 149900, finishing: ['phone'] });
    expect(m[3]).toEqual({ month: '2027-03', total: 234000, finishing: ['bike'] });
    expect(m[4]).toEqual({ month: '2027-04', total: 0, finishing: [] });
    expect(m[11]!.month).toBe('2027-11');
  });

  test('a loan that starts later joins from its first month', () => {
    const later = obl({ id: 'later', amount: 100000, startDate: '2027-02-10', totalInstalments: 12 });
    const m = monthlyOutflow([later], '2026-12', 4);
    expect(m.map((x) => x.total)).toEqual([0, 0, 100000, 100000]);
  });
});

describe('yearlyCost and isLoan', () => {
  test('monthly charge times twelve; varies is unknown', () => {
    expect(yearlyCost({ amount: 64900 })).toBe(778800);
    expect(yearlyCost({ amount: null })).toBeNull();
  });
  test('only EMIs are loans', () => {
    expect(isLoan({ type: 'emi' })).toBe(true);
    expect(isLoan({ type: 'subscription' })).toBe(false);
    expect(isLoan({ type: 'credit_card' })).toBe(false);
  });
});

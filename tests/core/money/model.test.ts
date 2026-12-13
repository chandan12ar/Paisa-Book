import { goalPerMonth, lendStatus, lendSummary } from '../../../src/features/money/model';

describe('money model', () => {
  const base = { direction: 'out' as const, amount: 100000, repaid: 0, dueDate: null, settledAt: null };
  it('classifies lends', () => {
    expect(lendStatus(base, '2026-12-13')).toBe('open');
    expect(lendStatus({ ...base, dueDate: '2026-12-01' }, '2026-12-13')).toBe('overdue');
    expect(lendStatus({ ...base, repaid: 100000 }, '2026-12-13')).toBe('settled');
    expect(lendStatus({ ...base, settledAt: '2026-12-02' }, '2026-12-13')).toBe('settled');
  });
  it('sums what is left both ways', () => {
    const s = lendSummary(
      [
        { ...base, repaid: 40000, dueDate: '2026-12-01' },
        { ...base, direction: 'in', amount: 50000 },
        { ...base, settledAt: 'x' },
      ],
      '2026-12-13',
    );
    expect(s).toEqual({ owedToYou: 60000, youOwe: 50000, overdue: 1, open: 2 });
  });
  it('works out a monthly amount for goals', () => {
    expect(goalPerMonth(1200000, 200000, '2027-05-31', '2026-12-13')).toBe(Math.ceil(1000000 / 6));
    expect(goalPerMonth(100, 100, '2027-05-31', '2026-12-13')).toBeNull();
    expect(goalPerMonth(100, 0, null, '2026-12-13')).toBeNull();
  });
});

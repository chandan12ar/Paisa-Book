import {
  addMonths,
  dueDateFor,
  missingInstalments,
  scheduleDueDates,
  timeStatus,
} from '../../../src/core/emi/schedule';
import { obl } from './fixtures';

describe('EMI schedule', () => {
  it('clamps the due day to the month length', () => {
    expect(dueDateFor(31, '2027-02')).toBe('2027-02-28');
    expect(dueDateFor(31, '2028-02')).toBe('2028-02-29');
    expect(dueDateFor(31, '2026-04')).toBe('2026-04-30');
    expect(dueDateFor(31, '2026-01')).toBe('2026-01-31');
  });
  it('month arithmetic crosses years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });
  it('generates up to total instalments', () => {
    expect(scheduleDueDates(obl(), '2026-12-13')).toEqual([
      '2026-10-03',
      '2026-11-03',
      '2026-12-03',
      '2027-01-03',
      '2027-02-03',
      '2027-03-03',
    ]);
  });
  it('open-ended obligations stop at today + 12 months, and end dates cut', () => {
    expect(scheduleDueDates(obl({ totalInstalments: null }), '2026-12-13')).toHaveLength(15); // Oct 2026 … Dec 2027
    expect(scheduleDueDates(obl({ totalInstalments: null, endDate: '2027-01-02' }), '2026-12-13').at(-1)).toBe(
      '2026-12-03',
    );
  });
  it('is idempotent', () => {
    const o = obl();
    const first = missingInstalments(o, [], '2026-12-13');
    expect(
      missingInstalments(
        o,
        first.map((x) => x.dueDate),
        '2026-12-13',
      ),
    ).toEqual([]);
  });
  it('moves upcoming → due → missed after grace, never touches paid', () => {
    const i = { dueDate: '2026-12-03', status: 'upcoming' as const };
    expect(timeStatus(i, 2, '2026-12-02')).toBe('upcoming');
    expect(timeStatus(i, 2, '2026-12-03')).toBe('due');
    expect(timeStatus(i, 2, '2026-12-05')).toBe('due');
    expect(timeStatus(i, 2, '2026-12-06')).toBe('missed');
    expect(timeStatus({ ...i, status: 'paid' }, 2, '2027-01-01')).toBe('paid');
  });
});

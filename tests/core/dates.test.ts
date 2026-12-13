import {
  addDays,
  daysInMonth,
  diffDays,
  formatDate,
  formatDateShort,
  isValidISODate,
  istMidnight,
  monthOf,
  toISODate,
  toTimeHHmm,
  weekStart,
} from '../../src/core/dates';

describe('dates (Asia/Kolkata)', () => {
  test('converts UTC instants to IST business dates', () => {
    expect(toISODate(new Date('2026-12-05T18:29:00Z'))).toBe('2026-12-05');
    expect(toISODate(new Date('2026-12-05T18:30:00Z'))).toBe('2026-12-06');
    expect(toTimeHHmm(new Date('2026-12-05T18:30:00Z'))).toBe('00:00');
  });
  test('month lengths incl. leap years', () => {
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 4)).toBe(30);
  });
  test('date arithmetic', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2026-12-01', '2026-12-06')).toBe(5);
    expect(monthOf('2026-12-06')).toBe('2026-12');
    expect(istMidnight('2026-12-06').toISOString()).toBe('2026-12-05T18:30:00.000Z');
  });
  test('validation and formatting', () => {
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('6-12-2026')).toBe(false);
    expect(formatDate('2026-12-06')).toBe('6 Dec 2026');
    expect(formatDateShort('2026-01-15')).toBe('15 Jan');
  });
  test('weeks start on Monday', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // Sunday → previous Monday
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // Monday
  });
});

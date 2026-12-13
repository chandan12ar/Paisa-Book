import {
  bestStreak,
  cleanDailySave,
  currentStreak,
  DEFAULT_DAILY_TARGET,
  KEEP_DAYS,
  lastDays,
  lineFor,
  recordSave,
  savedInMonth,
} from '../../../src/core/habits/daily-save';
import { daysLeftLabel, dueReminders, reminderLevel } from '../../../src/core/habits/reminders';

const due = (id: string, dueDate: string, name = id) => ({ id, dueDate, name });

describe('EMI reminders', () => {
  it('keeps overdue and the next 7 days, overdue first, then soonest', () => {
    const r = dueReminders(
      [
        due('later', '2026-12-25'),
        due('soon', '2026-12-16'),
        due('late', '2026-12-10'),
        due('today', '2026-12-13'),
        due('edge', '2026-12-20'),
      ],
      '2026-12-13',
    );
    expect(r.map((x) => [x.id, x.daysLeft])).toEqual([
      ['late', -3],
      ['today', 0],
      ['soon', 3],
      ['edge', 7],
    ]);
  });

  it('drops duplicates (the same instalment in two lists)', () => {
    expect(dueReminders([due('a', '2026-12-14'), due('a', '2026-12-14')], '2026-12-13')).toHaveLength(1);
  });

  it('says how long is left in plain words', () => {
    expect(daysLeftLabel(0)).toBe('Due today');
    expect(daysLeftLabel(1)).toBe('Due tomorrow');
    expect(daysLeftLabel(3)).toBe('3 days left');
    expect(daysLeftLabel(-1)).toBe('Overdue by 1 day');
    expect(daysLeftLabel(-4)).toBe('Overdue by 4 days');
    expect([reminderLevel(-1), reminderLevel(0), reminderLevel(3), reminderLevel(4)]).toEqual([
      'overdue',
      'soon',
      'soon',
      'later',
    ]);
  });
});

describe('daily saving habit', () => {
  const days = { '2026-12-10': 100_00, '2026-12-11': 50_00, '2026-12-12': 100_00 };

  it('counts the streak up to yesterday while today is still open, and including today once saved', () => {
    expect(currentStreak(days, '2026-12-13')).toBe(3);
    expect(currentStreak({ ...days, '2026-12-13': 10_00 }, '2026-12-13')).toBe(4);
    expect(currentStreak(days, '2026-12-14')).toBe(0);
    expect(currentStreak({}, '2026-12-13')).toBe(0);
  });

  it('finds the best streak across month ends and gaps', () => {
    expect(bestStreak({ '2026-11-29': 1, '2026-11-30': 1, '2026-12-01': 1, '2026-12-03': 1 })).toBe(3);
    expect(bestStreak({})).toBe(0);
  });

  it('totals a month and lists the last 7 days oldest first', () => {
    expect(savedInMonth({ ...days, '2026-11-30': 999 }, '2026-12')).toBe(250_00);
    const w = lastDays(days, '2026-12-13');
    expect(w).toHaveLength(7);
    expect(w[0]!.date).toBe('2026-12-07');
    expect(w[6]).toEqual({ date: '2026-12-13', amount: 0 });
    expect(w[5]).toEqual({ date: '2026-12-12', amount: 100_00 });
  });

  it('records, replaces and clears a day, and drops very old days', () => {
    let s = cleanDailySave(null);
    expect(s.target).toBe(DEFAULT_DAILY_TARGET);
    s = recordSave(s, '2026-12-13', 100_00, '2026-12-13');
    s = recordSave(s, '2026-12-13', 150_00, '2026-12-13');
    expect(s.days['2026-12-13']).toBe(150_00);
    s = recordSave(s, '2026-12-13', 0, '2026-12-13');
    expect(s.days['2026-12-13']).toBeUndefined();
    s = recordSave({ target: 1, days: { '2020-01-01': 5 } }, '2026-12-13', 1, '2026-12-13');
    expect(Object.keys(s.days)).toEqual(['2026-12-13']);
    expect(KEEP_DAYS).toBeGreaterThan(365);
  });

  it('cleans bad stored data', () => {
    expect(cleanDailySave({ target: -5, days: { bad: 1, '2026-12-01': 'x', '2026-12-02': 300 } })).toEqual({
      target: DEFAULT_DAILY_TARGET,
      days: { '2026-12-02': 300 },
    });
  });

  it('shows one motivation line a day', () => {
    expect(lineFor('2026-12-13')).toBe(lineFor('2026-12-13'));
    expect(typeof lineFor('2026-12-14')).toBe('string');
  });
});

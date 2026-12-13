import {
  buildPlan,
  DEFAULT_PREFS,
  doubleAlert,
  istAt,
  MAX_SCHEDULED,
  outOfQuiet,
  type DueReminderInput,
} from '../../../src/notify/plan';

const due = (i: number, date: string, p: Partial<DueReminderInput> = {}): DueReminderInput => ({
  instalmentId: `i${i}`,
  name: 'Snapmint',
  amount: 149900,
  dueDate: date,
  accountLabel: 'Union ••0002',
  mandate: 'nach',
  remindDays: [3, 1, 0],
  ...p,
});
const now = istAt('2026-12-13', '10:00');

describe('notification plan', () => {
  it('schedules T-3, T-1, T-0 and the evening check, in the future only', () => {
    const plan = buildPlan({
      now,
      prefs: { ...DEFAULT_PREFS, weeklyReview: false },
      hideAmounts: false,
      dues: [due(1, '2026-12-15')],
      shortfalls: [],
    });
    expect(plan.map((p) => p.key)).toEqual(['due:i1:T-1', 'due:i1:T-0', 'evening:i1']); // T-3 (12 Dec) is past
    expect(plan[0]!.title).toBe('Tomorrow: ₹1,499 Snapmint from Union ••0002');
    expect(plan[0]!.body).toContain("don't pay it manually");
    expect(plan[0]!.at.toISOString()).toBe('2026-12-14T03:30:00.000Z');
  });
  it('never exceeds 50 and keeps the most urgent', () => {
    const dues = Array.from({ length: 40 }, (_, i) => due(i, `2027-01-${String((i % 28) + 1).padStart(2, '0')}`));
    const plan = buildPlan({
      now,
      prefs: DEFAULT_PREFS,
      hideAmounts: false,
      dues,
      shortfalls: [{ accountId: 'u', accountLabel: 'Union ••0002', short: 50000, count: 2, firstDue: '2027-01-02' }],
    });
    expect(plan).toHaveLength(MAX_SCHEDULED);
    expect(plan.some((p) => p.key.startsWith('shortfall'))).toBe(true);
    expect(plan.some((p) => p.key.startsWith('weekly'))).toBe(false); // lowest priority drops first
    expect([...plan].sort((a, b) => a.at.getTime() - b.at.getTime())).toEqual(plan);
  });
  it('moves quiet-hour times to 07:00', () => {
    expect(outOfQuiet(istAt('2026-12-14', '23:30'), DEFAULT_PREFS).toISOString()).toBe(
      istAt('2026-12-15', '07:00').toISOString(),
    );
    expect(outOfQuiet(istAt('2026-12-14', '05:00'), DEFAULT_PREFS).toISOString()).toBe(
      istAt('2026-12-14', '07:00').toISOString(),
    );
    expect(outOfQuiet(istAt('2026-12-14', '09:00'), DEFAULT_PREFS).toISOString()).toBe(
      istAt('2026-12-14', '09:00').toISOString(),
    );
  });
  it('privacy mode hides names and amounts', () => {
    const plan = buildPlan({
      now,
      prefs: { ...DEFAULT_PREFS, weeklyReview: false },
      hideAmounts: true,
      dues: [due(1, '2026-12-15')],
      shortfalls: [],
    });
    for (const p of plan) {
      expect(p.title + p.body).not.toMatch(/₹|Snapmint|Union/);
    }
    expect(plan[0]!.title).toBe('EMI due tomorrow');
    expect(
      doubleAlert({ instalmentId: 'x', name: 'Snapmint', amount: 149900, times: [], accountLabel: null }, true).title,
    ).toBe('Possible double EMI');
  });
  it('adds Sunday weekly reviews', () => {
    const plan = buildPlan({ now, prefs: DEFAULT_PREFS, hideAmounts: false, dues: [], shortfalls: [] });
    expect(plan[0]!.key).toBe('weekly:2026-12-13');
    expect(plan.length).toBeGreaterThanOrEqual(8);
  });
});

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { legacyPayMethod, planLegacyImport } from '../../../src/core/import/legacy-v15';

const sample = JSON.parse(readFileSync(join(__dirname, '../../fixtures/legacy/v15-sample.json'), 'utf8'));
const paise = (r: number) => Math.round(Number((r * 100).toPrecision(12)));

describe('legacy v15 import plan', () => {
  const plan = planLegacyImport(sample);
  const goodTxs = sample.txs.filter(
    (t: { amt: number; date: string }) => t.amt > 0 && /^\d{4}-\d{2}-\d{2}/.test(t.date),
  );

  it('maps every valid expense with exact totals and skips bad rows', () => {
    const exp = plan.txns.filter((t) => t.kind === 'expense');
    expect(exp).toHaveLength(goodTxs.length);
    expect(plan.skipped).toBe(2);
    const total = exp.reduce((s, t) => s + t.amount, 0);
    expect(total).toBe(goodTxs.reduce((s: number, t: { amt: number }) => s + paise(t.amt), 0));
    expect(exp.find((t) => t.legacyId === 'v15:tx:s1b')!.amount).toBe(101);
  });

  it('applies category renames, keeps built-ins and creates custom categories', () => {
    const byKey = new Map(plan.categories.map((c) => [c.key, c]));
    expect(byKey.get('commute')).toMatchObject({ name: 'Commute', emoji: '🛵', existingId: null });
    expect(byKey.has('travel')).toBe(false);
    expect(byKey.get('food – self')).toMatchObject({ existingId: 'cat_food_self', monthlyLimit: 600000 });
    // Gym is a built-in since Dec 2026, so his v15 Gym lands in it.
    expect(byKey.get('gym')).toMatchObject({ emoji: '🏋️', existingId: 'cat_gym' });
    expect(plan.txns.find((t) => t.legacyId === 'v15:tx:t3')!.categoryKey).toBe('commute');
  });

  it('maps pay methods, cash, recurring tags, splits and ISO dates', () => {
    expect(['PhonePe', 'GPay', 'Paytm'].map(legacyPayMethod)).toEqual(['upi', 'upi', 'upi']);
    expect(legacyPayMethod('Card')).toBe('card');
    expect(legacyPayMethod('Cash')).toBe('cash');
    expect(legacyPayMethod('Something')).toBe('other');
    const t1 = plan.txns.find((t) => t.legacyId === 'v15:tx:t1')!;
    expect(t1.tags).toEqual(['recurring']);
    expect(t1.date).toBe('2025-01-01'); // 14:30Z is 20:00 IST, same day
    const split = plan.txns.filter((t) => t.splitGroupId === 'v15:split:sp1');
    expect(split).toHaveLength(2);
    expect(plan.txns.filter((t) => t.cash).every((t) => t.payMethod === 'cash')).toBe(true);
  });

  it('maps incomes, budgets, recurring rules, lends and goals', () => {
    const inc = plan.txns.filter((t) => t.kind === 'income');
    expect(inc.map((t) => t.amount)).toEqual([8500000, 8500000, 125050]);
    expect(plan.budgets).toEqual([
      { month: 'default', amount: 2500000, rollover: true },
      { month: '2026-01', amount: 2200000, rollover: true },
      { month: '2026-02', amount: 3000000, rollover: true },
    ]);
    expect(plan.obligations.map((o) => [o.name, o.type, o.dueDay])).toEqual([
      ['House rent', 'rent', 5],
      ['Netflix', 'subscription', 18],
      ['Electricity', 'bill', 31],
    ]);
    expect(plan.incomeSources).toEqual([{ name: 'Salary', amount: 8500000, expectedDay: 1 }]);
    expect(plan.lends.map((l) => [l.direction, l.amount, l.payments.length])).toEqual([
      ['out', 200000, 1],
      ['in', 150000, 0],
    ]);
    expect(plan.goals[0]).toMatchObject({ target: 10000000, payments: [{ amount: 1000000 }, { amount: 500000 }] });
  });

  it('accepts a bare v1 array and junk without throwing', () => {
    expect(planLegacyImport([{ id: 'a', amt: 10, cat: 'Rent', date: '2024-01-01' }]).txns).toHaveLength(1);
    expect(planLegacyImport(null).txns).toHaveLength(0);
    expect(planLegacyImport({ txs: 'nope', lends: [1] }).skipped).toBe(1);
  });

  it('reports a preview of the date range and totals per year', () => {
    expect(plan.stats.from).toBe('2025-01-01');
    expect(Object.keys(plan.stats.spendByYear).sort()).toEqual(['2025', '2026']);
  });
});

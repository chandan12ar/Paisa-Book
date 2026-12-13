import type { Advice } from '../../../src/core/intelligence/advice';
import type { Finding } from '../../../src/core/intelligence/detectors';
import { fromFinding, fromPlanAdvice, topAdvice } from '../../../src/core/intelligence/top-advice';

const advice = (o: Partial<Advice>): Advice => ({
  id: 'x',
  tone: 'tip',
  title: 'Title',
  body: 'Body',
  saving: null,
  weight: 0,
  ...o,
});
const finding = (o: Partial<Finding>): Finding => ({
  id: 'f',
  title: 'Seen',
  detail: 'Detail',
  amount: 1_000,
  severity: 'info',
  action: 'none',
  ...o,
});

describe('topAdvice', () => {
  test('plan advice a shown finding already covers is left out', () => {
    const shown = [
      finding({ id: 'limit_cat_travel', categoryId: 'cat_travel', severity: 'alert' }),
      finding({ id: 'subs_tracked' }),
      finding({ id: 'lent_open' }),
      finding({ id: 'food_delivery' }),
    ];
    const out = topAdvice(
      [
        advice({ id: 'cat_cat_travel', tone: 'warn', weight: 9 }),
        advice({ id: 'subs' }),
        advice({ id: 'lent_overdue' }),
        advice({ id: 'small_food' }),
        advice({ id: 'repay_urgent', tone: 'warn', weight: 5 }),
      ],
      shown,
      shown,
    );
    expect(out.map((a) => a.id)).toEqual(['repay_urgent']);
    expect(out[0]!.action).toBe('plan');
  });

  test('findings not shown fill in, warnings and bigger money first, at most 3', () => {
    const shown = [finding({ id: 'a' })];
    const out = topAdvice(
      [advice({ id: 'kept', tone: 'good' })],
      [
        shown[0]!,
        finding({ id: 'b', amount: 10 }),
        finding({ id: 'c', amount: 500, severity: 'warn' }),
        finding({ id: 'd', amount: 50 }),
      ],
      shown,
    );
    expect(out.map((a) => a.id)).toEqual(['c', 'd', 'b']);
  });

  test('a past month has no plan advice', () => {
    expect(topAdvice(null, [], [])).toEqual([]);
  });
});

describe('conversions', () => {
  test('plan advice keeps its saving and its category', () => {
    const a = fromPlanAdvice(advice({ id: 'cat_cat_food_self', tone: 'warn', saving: 400, weight: 400 }));
    expect(a).toMatchObject({
      categoryId: 'cat_food_self',
      action: 'entries',
      amount: 400,
      amountLabel: 'could save a month',
    });
    expect(fromPlanAdvice(advice({ id: 'merchant_m1' })).action).toBe('none');
    expect(fromPlanAdvice(advice({ id: 'subs' })).action).toBe('bills');
  });

  test('a finding becomes a tip or a warning', () => {
    expect(fromFinding(finding({ severity: 'alert' })).tone).toBe('warn');
    expect(fromFinding(finding({ severity: 'info', amount: 0 })).amount).toBeNull();
    expect(fromFinding(finding({ action: 'entries' })).action).toBe('none');
    expect(fromFinding(finding({ action: 'entries', categoryId: 'cat_x' })).action).toBe('entries');
  });
});

import { emptyModel, predict, train, untrain } from '../../src/core/categorise/bayes';
import { categorise, type Rule } from '../../src/core/categorise/categorise';
import { SEED_RULES } from '../../src/core/categorise/defaults';

const systemRules: Rule[] = SEED_RULES.flatMap((r) =>
  r.patterns.map((p) => ({
    pattern: p,
    field: 'any' as const,
    categoryId: r.categoryId,
    priority: 0,
    createdBy: 'system' as const,
  })),
);
const base = { vpa: null, note: null, amount: 25000 };

describe('categorise precedence', () => {
  test('system rule → 85', () => {
    expect(categorise({ ...base, merchant: 'Swiggy' }, { rules: systemRules })).toMatchObject({
      categoryId: 'cat_food_self',
      confidence: 85,
    });
  });
  test('merchant memory beats system rules; user rule beats everything', () => {
    expect(
      categorise({ ...base, merchant: 'Swiggy' }, { rules: systemRules, merchantDefault: 'cat_food_family' }),
    ).toMatchObject({ categoryId: 'cat_food_family', confidence: 98 });
    const user: Rule = {
      pattern: 'swiggy',
      field: 'merchant',
      categoryId: 'cat_food_friends',
      priority: 10,
      createdBy: 'user',
    };
    expect(
      categorise(
        { ...base, merchant: 'Swiggy' },
        { rules: [...systemRules, user], merchantDefault: 'cat_food_family' },
      ),
    ).toMatchObject({ categoryId: 'cat_food_friends', confidence: 100 });
  });
  test('falls back to Other with 0 confidence, or People for a person', () => {
    expect(categorise({ ...base, merchant: 'Zzz Unknown' }, { rules: systemRules })).toMatchObject({
      categoryId: 'cat_other',
      confidence: 0,
    });
    expect(
      categorise({ ...base, merchant: 'Ravi', isPerson: true }, { rules: systemRules, peopleCategoryId: 'cat_people' }),
    ).toMatchObject({ categoryId: 'cat_people' });
  });
});

describe('naive Bayes', () => {
  test('learns merchants and amounts, caps confidence at 90', () => {
    const m = emptyModel();
    for (let i = 0; i < 6; i++)
      train(m, { merchant: 'Ramu Tea Stall', vpa: null, note: null, amount: 2000 }, 'cat_food_self');
    for (let i = 0; i < 6; i++)
      train(m, { merchant: 'Shell Petrol Bunk', vpa: null, note: null, amount: 150000 }, 'cat_fuel');
    const tea = predict(m, { merchant: 'Ramu Tea', vpa: null, note: null, amount: 1500 });
    expect(tea?.categoryId).toBe('cat_food_self');
    expect(tea!.confidence).toBeLessThanOrEqual(90);
    expect(predict(m, { merchant: 'Petrol', vpa: null, note: null, amount: 200000 })?.categoryId).toBe('cat_fuel');
  });
  test('untrain reverses a training example; empty model predicts nothing', () => {
    const m = emptyModel();
    train(m, { merchant: 'X Shop', vpa: null, note: null, amount: 100 }, 'cat_other');
    untrain(m, { merchant: 'X Shop', vpa: null, note: null, amount: 100 }, 'cat_other');
    expect(predict(m, { merchant: 'X Shop', vpa: null, note: null, amount: 100 })).toBeNull();
    expect(JSON.parse(JSON.stringify(m)).v).toBe(1);
  });
  test('uses Bayes when no rule matches', () => {
    const m = emptyModel();
    for (let i = 0; i < 5; i++)
      train(m, { merchant: 'Kumar Stores', vpa: null, note: null, amount: 30000 }, 'cat_essentials');
    expect(
      categorise({ merchant: 'Kumar Stores', vpa: null, note: null, amount: 30000 }, { rules: systemRules, bayes: m })
        .categoryId,
    ).toBe('cat_essentials');
  });
});

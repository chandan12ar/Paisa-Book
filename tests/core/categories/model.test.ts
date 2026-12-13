import { emptyModel } from '../../../src/core/categorise/bayes';
import { learnedCounts, moveItem, validateRulePattern } from '../../../src/features/categories/model';

describe('category settings model', () => {
  it('moves items and clamps at the ends', () => {
    expect(moveItem(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(moveItem(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c'], 'zz', 1)).toEqual(['a', 'b', 'c']);
  });

  it('counts learned examples', () => {
    const m = emptyModel();
    m.docs = { cat_food_self: 3, cat_travel: 2, cat_x: 0 };
    const r = learnedCounts(m);
    expect(r.total).toBe(5);
    expect(r.byCategory.get('cat_food_self')).toBe(3);
    expect(r.byCategory.has('cat_x')).toBe(false);
  });

  it('validates rule patterns', () => {
    expect(validateRulePattern('  Big  Bazaar ', [])).toEqual({ ok: true, pattern: 'big bazaar' });
    expect(validateRulePattern('ab', []).ok).toBe(false);
    expect(validateRulePattern('gym', ['gym']).ok).toBe(false);
    expect(validateRulePattern('x'.repeat(41), []).ok).toBe(false);
  });
});

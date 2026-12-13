import { categorise, type Rule } from '../../../src/core/categorise/categorise';
import { emptyModel, train } from '../../../src/core/categorise/bayes';
import {
  DEFAULT_CATEGORIES,
  OTHER_CATEGORY_ID,
  PEOPLE_CATEGORY_ID,
  INCOME_CATEGORY_ID,
  EMI_CATEGORY_ID,
  SEED_RULES,
  seedRuleId,
  SYSTEM_CATEGORY_IDS,
  visibleDefaults,
} from '../../../src/core/categorise/defaults';
import { categorySections, moveWithinSection } from '../../../src/core/categorise/sections';
import {
  ADDED_CATEGORY_IDS,
  isPristineOrder,
  LEGACY_DEFAULT_ORDER,
  mergeBayesCategory,
  planCategoryOrder,
} from '../../../src/core/categorise/upgrade';
import { planLegacyImport } from '../../../src/core/import/legacy-v15';

const rules: Rule[] = SEED_RULES.flatMap((r) =>
  r.patterns.map((p) => ({
    pattern: p,
    field: 'any' as const,
    categoryId: r.categoryId,
    priority: 0,
    createdBy: 'system' as const,
  })),
);
const guess = (merchant: string) =>
  categorise({ merchant, vpa: null, note: null, amount: 10000 }, { rules }).categoryId;

describe('default categories (Dec 2026 set)', () => {
  it('has unique ids, names and colours', () => {
    const ids = DEFAULT_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    const names = DEFAULT_CATEGORIES.map((c) => c.name.toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    const colors = DEFAULT_CATEGORIES.map((c) => c.color.toLowerCase());
    expect(new Set(colors).size).toBe(colors.length);
    for (const c of DEFAULT_CATEGORIES) expect(c.color).toMatch(/^#[0-9A-F]{6}$/i);
  });

  it('is in the owner’s order, with the system categories last and Fuel folded away', () => {
    expect(visibleDefaults().map((c) => c.name)).toEqual([
      'Futsal',
      'Food – Self',
      'Food – Family',
      'Food – Friends',
      'Mobile Recharge',
      'AI & Tech Subscriptions',
      'City Trips',
      'Rent',
      'Utilities',
      'Daily Essentials',
      'Travel',
      'Shopping',
      'Entertainment',
      'Gifts',
      'Health & Medicine',
      'Electrical & Electronics',
      'Savings & Investment',
      'Loans & EMIs',
      'Vehicle',
      'Gym',
      'Family Home',
      'Second Home',
      'Family Support',
      'People',
      'Income',
      'Other',
    ]);
    const fuel = DEFAULT_CATEGORIES.find((c) => c.id === 'cat_fuel')!;
    expect(fuel).toMatchObject({ hidden: true, mergedInto: 'cat_vehicle' });
  });

  it('keeps every id the app relies on, and every old id so old data resolves', () => {
    const ids = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
    for (const id of [
      OTHER_CATEGORY_ID,
      PEOPLE_CATEGORY_ID,
      INCOME_CATEGORY_ID,
      EMI_CATEGORY_ID,
      ...SYSTEM_CATEGORY_IDS,
    ])
      expect(ids.has(id)).toBe(true);
    for (const id of LEGACY_DEFAULT_ORDER) expect(ids.has(id)).toBe(true);
    expect(ADDED_CATEGORY_IDS).toEqual([
      'cat_futsal',
      'cat_bangalore',
      'cat_vehicle',
      'cat_gym',
      'cat_mysore_home',
      'cat_shimoga_home',
      'cat_appa',
    ]);
  });

  it('remembers the old names of renamed categories', () => {
    const legacy = (id: string) => DEFAULT_CATEGORIES.find((c) => c.id === id)!.legacyNames;
    expect(legacy('cat_utilities')).toEqual(['Utilities (Bills)']);
    expect(legacy('cat_health')).toEqual(['Health / Medical']);
    expect(legacy('cat_emi')).toEqual(['EMI & Loans']);
    expect(legacy('cat_vehicle')).toEqual(['Fuel']);
  });

  it('seed rules point at real, visible categories and have unique row ids', () => {
    const visible = new Set(visibleDefaults().map((c) => c.id));
    const rowIds = SEED_RULES.flatMap((r) => r.patterns.map((p) => seedRuleId(r.categoryId, p)));
    expect(new Set(rowIds).size).toBe(rowIds.length);
    for (const r of SEED_RULES) expect(visible.has(r.categoryId)).toBe(true);
    for (const id of ['cat_mysore_home', 'cat_shimoga_home', 'cat_appa', 'cat_bangalore'])
      expect(SEED_RULES.some((r) => r.categoryId === id)).toBe(false);
  });

  it('files fuel, tolls, servicing and gyms', () => {
    expect(guess('HPCL PETROL PUMP PUNE')).toBe('cat_vehicle');
    expect(guess('INDIAN OIL')).toBe('cat_vehicle');
    expect(guess('Shell Petrol Bunk')).toBe('cat_vehicle');
    expect(guess('PAYTM FASTAG RECHARGE')).toBe('cat_vehicle');
    expect(guess('APOLLO TYRES')).toBe('cat_vehicle');
    expect(guess('Apollo Pharmacy')).toBe('cat_health');
    expect(guess('Ravi Bike Service Centre')).toBe('cat_vehicle');
    expect(guess('CULTFIT')).toBe('cat_gym');
    expect(guess('Sculpt Fitness Studio')).toBe('cat_gym');
    expect(guess('Iron Gym')).toBe('cat_gym');
    expect(guess('Culture Cafe')).toBe('cat_food_self');
  });
});

describe('upgrade order planning', () => {
  const old = LEGACY_DEFAULT_ORDER.map((id, i) => ({ id, sortOrder: i }));
  const added = ADDED_CATEGORY_IDS.map((id) => ({ id, sortOrder: DEFAULT_CATEGORIES.findIndex((c) => c.id === id) }));

  it('treats untouched installs as pristine and applies the new order', () => {
    expect(isPristineOrder([...old, ...added])).toBe(true);
    const plan = planCategoryOrder([...old, ...added, { id: 'cat_u_1', sortOrder: 500 }]);
    expect(plan).toEqual([...visibleDefaults().map((c) => c.id), 'cat_u_1', 'cat_fuel']);
  });

  it('keeps a hand-made order and adds the new ones before the system categories', () => {
    const order = ['cat_travel', ...LEGACY_DEFAULT_ORDER.filter((id) => id !== 'cat_travel')];
    const mine = order.map((id, i) => ({ id, sortOrder: (i + 1) * 10 }));
    expect(isPristineOrder(mine)).toBe(false);
    const plan = planCategoryOrder([...mine, ...added]);
    expect(plan[0]).toBe('cat_travel');
    const firstSystem = plan.findIndex((id) => (SYSTEM_CATEGORY_IDS as readonly string[]).includes(id));
    expect(plan.slice(firstSystem - ADDED_CATEGORY_IDS.length, firstSystem)).toEqual([...ADDED_CATEGORY_IDS]);
    expect(plan[plan.length - 1]).toBe('cat_fuel');
    expect(new Set(plan).size).toBe(plan.length);
  });
});

describe('learned model merge', () => {
  it('adds the counts of one category into another and leaves the rest', () => {
    let m = emptyModel();
    m = train(m, { merchant: 'Test Petrol', vpa: null, note: null, amount: 10000 }, 'cat_fuel');
    m = train(m, { merchant: 'Test Service', vpa: null, note: null, amount: 10000 }, 'cat_vehicle');
    m = train(m, { merchant: 'Test Cafe', vpa: null, note: null, amount: 10000 }, 'cat_food_self');
    const before = JSON.stringify(m);
    const out = mergeBayesCategory(m, 'cat_fuel', 'cat_vehicle');
    expect(JSON.stringify(m)).toBe(before); // input untouched
    expect(out.docs).toEqual({ cat_vehicle: 2, cat_food_self: 1 });
    expect(out.tokens.cat_vehicle!.petrol).toBe(1);
    expect(out.tokens.cat_vehicle!.service).toBe(1);
    expect(out.tokens.cat_vehicle!['amt:100-500']).toBe(2);
    expect(out.totals.cat_vehicle).toBe(m.totals.cat_fuel! + m.totals.cat_vehicle!);
    expect(out.tokens.cat_fuel).toBeUndefined();
    expect(mergeBayesCategory(out, 'cat_fuel', 'cat_vehicle')).toEqual(out);
  });
});

describe('categories screen sections', () => {
  const row = (id: string, group: string, hidden = false) => ({ id, group, hidden, sortOrder: 0 });
  const list = [
    row('a', 'Food & Drink'),
    row('x', 'Yours'),
    row('b', 'Home & Bills'),
    row('c', 'Food & Drink'),
    row('f', 'Getting Around', true),
    row('z', 'Mystery'),
  ];

  it('groups by the shipped group order, then his own, then hidden', () => {
    expect(categorySections(list).map((s) => [s.title, s.items.map((i) => i.id)])).toEqual([
      ['Food & Drink', ['a', 'c']],
      ['Home & Bills', ['b']],
      ['Yours', ['x']],
      ['Mystery', ['z']],
      ['Hidden', ['f']],
    ]);
  });

  it('moves a category past its neighbour in the same group only', () => {
    expect(moveWithinSection(list, 'c', -1)).toEqual(['c', 'x', 'b', 'a', 'f', 'z']);
    expect(moveWithinSection(list, 'a', -1)).toBeNull();
    expect(moveWithinSection(list, 'b', 1)).toBeNull();
    expect(moveWithinSection(list, 'nope', 1)).toBeNull();
  });
});

describe('v15 import with the renamed set', () => {
  it('maps old default names onto the same built-in categories', () => {
    const plan = planLegacyImport({
      v: 15,
      cats: ['Utilities (Bills)', 'Health / Medical', 'Fuel', 'EMI & Loans', 'Savings / Investment', 'Gym', 'Pets'],
      txs: [],
    });
    const byKey = new Map(plan.categories.map((c) => [c.key, c.existingId]));
    expect(byKey.get('utilities (bills)')).toBe('cat_utilities');
    expect(byKey.get('health / medical')).toBe('cat_health');
    expect(byKey.get('fuel')).toBe('cat_vehicle');
    expect(byKey.get('emi & loans')).toBe('cat_emi');
    expect(byKey.get('savings / investment')).toBe('cat_savings');
    expect(byKey.get('gym')).toBe('cat_gym');
    expect(byKey.get('pets')).toBeNull();
  });
});

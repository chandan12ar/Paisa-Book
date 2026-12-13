import { DEFAULT_CATEGORIES } from '../../../src/core/categorise/defaults';
import { categoryForChoice, choiceForCategory, quickTagChoices } from '../../../src/core/quicktag/choices';
import {
  alignCategoryFor,
  baseLabel,
  categoryBase,
  forWhomFromCategoryName,
  isForWhom,
  parseForWhom,
  resolveCategory,
} from '../../../src/core/quicktag/for-whom';
import { quickTagQueue, type QueueRow } from '../../../src/core/quicktag/queue';
import { parseCaptureTags, TAG_LIMITS } from '../../../src/core/quicktag/tags';
import {
  QUICK_TAG_MENU_CATEGORIES,
  QUICK_TAG_MENU_WHO,
  QUICK_TAG_NOTES,
  quickTagSteps,
} from '../../../src/features/relay/guide';

const cats = DEFAULT_CATEGORIES.map((c) => ({ ...c, hidden: c.hidden ?? false }));

describe('for whom', () => {
  it('reads what a Shortcut or a person typed', () => {
    expect(parseForWhom('Self')).toBe('self');
    expect(parseForWhom(' me ')).toBe('self');
    expect(parseForWhom('FAMILY')).toBe('family');
    expect(parseForWhom('friend')).toBe('friends');
    expect(parseForWhom('Someone  else')).toBe('other');
    expect(parseForWhom('neighbour')).toBeNull();
    expect(parseForWhom(3)).toBeNull();
    expect(isForWhom('friends')).toBe(true);
    expect(isForWhom('Friends')).toBe(false);
  });

  it('knows who the v15 food categories are for', () => {
    expect(forWhomFromCategoryName('Food – Family')).toBe('family');
    expect(forWhomFromCategoryName('Food - Friends')).toBe('friends');
    expect(forWhomFromCategoryName('Shopping')).toBeNull();
    expect(categoryBase('Food – Self')).toBe('food');
    expect(categoryBase('Utilities (Bills)')).toBe('utilities (bills)');
    expect(baseLabel('Food – Friends')).toBe('Food');
    expect(baseLabel('Gifts')).toBe('Gifts');
  });

  it('keeps the food category and "for whom" in step', () => {
    expect(alignCategoryFor('cat_food_self', 'family', cats)).toEqual({
      categoryId: 'cat_food_family',
      forWhom: 'family',
    });
    expect(alignCategoryFor('cat_food_friends', null, cats)).toEqual({
      categoryId: 'cat_food_friends',
      forWhom: 'friends',
    });
    // "Other" has no food category of its own: the category stays.
    expect(alignCategoryFor('cat_food_self', 'other', cats)).toEqual({ categoryId: 'cat_food_self', forWhom: 'other' });
    expect(alignCategoryFor('cat_gifts', 'family', cats)).toEqual({ categoryId: 'cat_gifts', forWhom: 'family' });
    expect(alignCategoryFor(null, 'self', cats)).toEqual({ categoryId: null, forWhom: 'self' });
  });

  it('finds the category a Shortcut named', () => {
    expect(resolveCategory('Food', null, cats)).toBe('cat_food_self');
    expect(resolveCategory('food', 'friends', cats)).toBe('cat_food_friends');
    expect(resolveCategory('Food – Family', null, cats)).toBe('cat_food_family');
    expect(resolveCategory('Bills', null, cats)).toBe('cat_utilities');
    expect(resolveCategory('Essentials', null, cats)).toBe('cat_essentials');
    expect(resolveCategory('groceries', null, cats)).toBe('cat_essentials');
    expect(resolveCategory('Health', null, cats)).toBe('cat_health');
    // Fuel was folded into Vehicle (Dec 2026); Shortcut menus set up earlier still say Fuel, Bills and EMI.
    expect(resolveCategory('petrol', null, cats)).toBe('cat_vehicle');
    expect(resolveCategory('Fuel', null, cats)).toBe('cat_vehicle');
    expect(resolveCategory('EMI', null, cats)).toBe('cat_emi');
    expect(resolveCategory('cat_travel', null, cats)).toBe('cat_travel');
    expect(resolveCategory('Space travel', null, cats)).toBeNull();
    expect(resolveCategory('', null, cats)).toBeNull();
    expect(resolveCategory(null, 'self', cats)).toBeNull();
  });
});

describe('capture tags from the Shortcut', () => {
  it('old payloads carry no tags', () => {
    expect(parseCaptureTags({})).toBeNull();
    expect(parseCaptureTags({ category: 'Skip', forWhom: 'skip', note: '  ' })).toBeNull();
  });

  it('cleans and caps what was sent', () => {
    expect(parseCaptureTags({ category: ' Food ', forWhom: 'Friends', note: 'birthday\n treat' })).toEqual({
      category: 'Food',
      forWhom: 'friends',
      note: 'birthday treat',
    });
    const long = parseCaptureTags({ note: 'x'.repeat(500), category: 7 })!;
    expect(long.note).toHaveLength(TAG_LIMITS.note);
    expect(long.category).toBeNull();
    expect(parseCaptureTags({ forWhom: 'Family' })).toEqual({ category: null, forWhom: 'family', note: null });
  });
});

describe('quick tag queue', () => {
  const now = new Date('2026-12-13T10:00:00Z');
  const row = (o: Partial<QueueRow>): QueueRow => ({
    id: 'x',
    date: '2026-12-13',
    time: '09:00',
    createdAt: '2026-12-13T09:59:30Z',
    source: 'sms',
    direction: 'debit',
    kind: 'expense',
    taggedAt: null,
    deletedAt: null,
    ...o,
  });

  it('asks about new captured spending, newest first', () => {
    const rows = [
      row({ id: 'a', time: '08:00' }),
      row({ id: 'b', time: '09:30' }),
      row({ id: 'c', date: '2026-12-12', time: '23:00' }),
      row({ id: 'n', source: 'notification', time: '07:00' }),
    ];
    expect(quickTagQueue(rows, now)).toEqual(['b', 'a', 'n', 'c']);
  });

  it('leaves out manual, tagged, deleted, money in, non-spending, old and already-shown entries', () => {
    const rows = [
      row({ id: 'manual', source: 'manual' }),
      row({ id: 'paste', source: 'paste' }),
      row({ id: 'tagged', taggedAt: '2026-12-13T09:59:50Z' }),
      row({ id: 'skipped', quickTagSkippedAt: '2026-12-13T09:59:50Z' }),
      row({ id: 'deleted', deletedAt: '2026-12-13T09:59:50Z' }),
      row({ id: 'credit', direction: 'credit', kind: 'income' }),
      row({ id: 'transfer', kind: 'transfer' }),
      row({ id: 'old', createdAt: '2026-12-09T09:00:00Z' }),
      row({ id: 'bad', createdAt: 'not a date' }),
      row({ id: 'seen' }),
      row({ id: 'ok' }),
    ];
    expect(quickTagQueue(rows, now, new Set(['seen']))).toEqual(['ok']);
  });
});

describe('quick tag choices', () => {
  it('shows recently used first and Food as one button', () => {
    const choices = quickTagChoices(
      cats.filter((c) => c.id !== 'cat_income'),
      ['cat_travel', 'cat_food_family', 'cat_travel', 'cat_unknown'],
    );
    expect(choices.slice(0, 3).map((c) => c.label)).toEqual(['Travel', 'Food', 'Mobile Recharge']);
    const food = choices[1]!;
    expect(food.categoryIds).toEqual(['cat_food_self', 'cat_food_family', 'cat_food_friends']);
    expect(food.emoji).toBe('🍜');
    expect(choices.filter((c) => c.label === 'Food')).toHaveLength(1);
    expect(choiceForCategory(choices, 'cat_food_friends')).toBe(food);
    expect(choiceForCategory(choices, null)).toBeNull();
  });

  it('turns a button and a "for whom" into the category to save', () => {
    const choices = quickTagChoices(cats, []);
    const food = choiceForCategory(choices, 'cat_food_self')!;
    const travel = choiceForCategory(choices, 'cat_travel')!;
    expect(categoryForChoice(food, 'friends', cats)).toBe('cat_food_friends');
    expect(categoryForChoice(food, null, cats)).toBe('cat_food_self');
    expect(categoryForChoice(food, null, cats, 'cat_food_family')).toBe('cat_food_family');
    expect(categoryForChoice(food, 'self', cats, 'cat_food_family')).toBe('cat_food_self');
    expect(categoryForChoice(travel, 'family', cats)).toBe('cat_travel');
  });

  it('skips hidden categories', () => {
    const hidden = cats.map((c) => (c.id === 'cat_rent' ? { ...c, hidden: true } : c));
    expect(quickTagChoices(hidden, []).some((c) => c.label === 'Rent')).toBe(false);
  });
});

describe('Shortcut guide for Quick tag', () => {
  it('every category in the Shortcut menu matches a default category', () => {
    for (const name of QUICK_TAG_MENU_CATEGORIES) expect(resolveCategory(name, null, cats)).not.toBeNull();
    for (const who of QUICK_TAG_MENU_WHO) expect(parseForWhom(who)).not.toBeNull();
  });

  it('spells out the menus, the note, the second send and the notification tap', () => {
    const steps = quickTagSteps('https://relay.example.invalid');
    const text = steps.map((s) => `${s.title} ${s.detail}`).join('\n');
    expect(text).toContain('Choose from Menu');
    expect(text).toContain('Ask for Input');
    expect(text).toContain('Skip');
    expect(text).toMatch(/category = Category, forWhom = ForWhom, note = Note/);
    expect(steps.at(-1)!.copy!.value).toBe('https://relay.example.invalid/v1/ingest');
    expect(QUICK_TAG_NOTES.join(' ')).toMatch(/notification/i);
  });

  it('asks about debit SMS that also say who was credited (no "contains credited → stop")', () => {
    const steps = quickTagSteps('https://relay.example.invalid');
    const gate = steps[0]!;
    expect(`${gate.title} ${gate.detail}`).not.toMatch(/contains credited/i);
    for (const w of ['debited', 'spent', 'sent']) expect(gate.title).toContain(w);
    expect(gate.detail).toMatch(/Otherwise add "Stop This Shortcut"/);
    // What the gate checks, applied to real-shaped debit SMS (synthetic): each passes.
    const passes = (sms: string) => /debited|spent|sent/i.test(sms);
    expect(passes('ICICI Bank Acct XX0012 debited for Rs 450.00 on 13-Dec-26; TEST CAFE credited. UPI:TEST0001')).toBe(
      true,
    );
    expect(passes('Rs.5,000.00 credited to A/c XX0042 by NEFT from TEST EMPLOYER')).toBe(false);
  });
});

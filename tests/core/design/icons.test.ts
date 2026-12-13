import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';

import { DEFAULT_CATEGORIES } from '../../../src/core/categorise/defaults';
import { allIconNames, CATEGORY_ICON, categoryIconName } from '../../../src/ui/icons/names';

describe('icons (design check)', () => {
  it('every icon name exists in the icon font that ships with Expo Go', () => {
    const missing = allIconNames().filter((n) => !(n in (glyphs as Record<string, number>)));
    expect(missing).toEqual([]);
  });

  it('every default category has its own icon', () => {
    for (const c of DEFAULT_CATEGORIES) expect(CATEGORY_ICON[c.id]).toBeTruthy();
  });

  it('gives the Dec 2026 categories their own icons', () => {
    expect(CATEGORY_ICON.cat_vehicle).toBe('car-sport');
    expect(CATEGORY_ICON.cat_gym).toBe('barbell');
    expect(CATEGORY_ICON.cat_appa).toBe('person-circle');
    expect(CATEGORY_ICON.cat_bangalore).toBe('business');
    expect(CATEGORY_ICON.cat_recharge).toBe('phone-portrait');
    expect(CATEGORY_ICON.cat_mysore_home).not.toBe(CATEGORY_ICON.cat_shimoga_home);
    // Visible categories never share an icon, so the grid reads at a glance.
    const visible = DEFAULT_CATEGORIES.filter((c) => !c.hidden).map((c) => CATEGORY_ICON[c.id]);
    expect(new Set(visible).size).toBe(visible.length);
  });

  it('guesses an icon for categories the user made', () => {
    expect(categoryIconName({ id: 'cat_x1', name: 'Groceries' })).toBe('basket');
    expect(categoryIconName({ id: 'cat_x2', name: 'Gym membership' })).toBe('barbell');
    expect(categoryIconName({ id: 'cat_x3', name: 'Zzz' })).toBe('pricetag');
    expect(categoryIconName(null)).toBe('help-circle');
  });
});

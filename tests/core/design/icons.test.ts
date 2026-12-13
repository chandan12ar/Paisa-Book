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

  it('guesses an icon for categories the user made', () => {
    expect(categoryIconName({ id: 'cat_x1', name: 'Groceries' })).toBe('basket');
    expect(categoryIconName({ id: 'cat_x2', name: 'Gym membership' })).toBe('barbell');
    expect(categoryIconName({ id: 'cat_x3', name: 'Zzz' })).toBe('pricetag');
    expect(categoryIconName(null)).toBe('help-circle');
  });
});

import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';

import { allIntelligenceIcons, findingIcon, SECTIONS } from '../../../src/features/insights/icons';

describe('Intelligence icons (design check)', () => {
  it('every icon name exists in the icon font that ships with Expo Go', () => {
    const missing = allIntelligenceIcons().filter((n) => !(n in (glyphs as Record<string, number>)));
    expect(missing).toEqual([]);
  });

  it('has the six sections in order', () => {
    expect(SECTIONS.map((s) => s.label)).toEqual(['Overview', 'Spending', 'People', 'Trends', 'Payees', 'Plan']);
  });

  it('picks an icon for findings and advice by id', () => {
    expect(findingIcon('food_delivery')).toBe('fast-food');
    expect(findingIcon('limit_cat_travel')).toBe('speedometer');
    expect(findingIcon('repeat_m1')).toBe('repeat');
    expect(findingIcon('something_new')).toBe('bulb');
  });
});

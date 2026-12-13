import glyphs from '@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json';

/** Every glyph the Home tab draws by name (header, hero, quick actions, setup, relay pill, empty state). */
const HOME_ICONS = [
  'eye',
  'eye-off',
  'arrow-up',
  'arrow-down',
  'add-circle',
  'clipboard',
  'pricetags',
  'cloud-download',
  'shield-checkmark',
  'receipt',
  'ellipse',
  'ellipse-outline',
  'checkmark-circle',
  'chevron-forward',
  'ellipsis-horizontal',
];

describe('Home icons (design check)', () => {
  it('exist in the icon font that ships with Expo Go', () => {
    expect(HOME_ICONS.filter((n) => !(n in (glyphs as Record<string, number>)))).toEqual([]);
  });
});

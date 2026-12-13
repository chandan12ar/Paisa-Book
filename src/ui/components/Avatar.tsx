import { View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

/** Round badge with an emoji or a letter, tinted by a data colour (categories) or the primary colour. */
export function Avatar({
  emoji,
  letter,
  color,
  size = 40,
}: {
  emoji?: string;
  letter?: string;
  color?: string | null;
  size?: number;
}) {
  const t = useTheme();
  const c = color ?? t.colors.primary;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: `${c}26`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{ fontSize: size * 0.45, lineHeight: size * 0.6, color: c, fontWeight: '700' }}
        maxFontSizeMultiplier={1}
      >
        {emoji ?? (letter ?? '?').slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

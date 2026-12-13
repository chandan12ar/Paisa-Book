import { Pressable, View } from 'react-native';

import { Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

export type RelayStatus = 'on' | 'problem' | 'off';

/** Auto-capture status as a small pill with a coloured dot. Tapping it opens the relay screen. */
export function RelayPill({ status, line, onPress }: { status: RelayStatus; line: string; onPress: () => void }) {
  const t = useTheme();
  const color = status === 'on' ? t.colors.success : status === 'problem' ? t.colors.danger : t.colors.warning;
  return (
    <View style={{ flexDirection: 'row' }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={line}
        accessibilityHint="Opens auto-capture settings"
        hitSlop={{ top: 6, bottom: 6 }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          minHeight: 32,
          paddingHorizontal: t.spacing.s3,
          borderRadius: t.radius.pill,
          borderWidth: 1,
          borderColor: t.colors.border,
          backgroundColor: pressed ? t.colors.surface2 : t.colors.surface,
        })}
      >
        <Icon name="ellipse" size={9} color={color} />
        <Text variant="footnote" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
          {line}
        </Text>
        <Icon name="chevron-forward" size={12} tone="tertiary" />
      </Pressable>
    </View>
  );
}

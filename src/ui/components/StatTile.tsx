import { Pressable, View, type ViewStyle } from 'react-native';

import { useTheme } from '../theme';
import { Eyebrow } from './Eyebrow';
import { Text } from './Text';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'accent';

/** One figure in a row of tiles: a small label, a big tabular number and an optional line under it. */
export function StatTile({
  label,
  value,
  sub,
  tone = 'primary',
  onPress,
  accessibilityLabel,
  style,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: ViewStyle;
  /** A colour stripe along the top of the tile. */
  accent?: string;
}) {
  const t = useTheme();
  const body = (
    <View
      style={[
        {
          flex: 1,
          minWidth: 0,
          backgroundColor: t.colors.surface,
          borderRadius: t.radius.r3,
          borderWidth: 1,
          borderColor: t.colors.border,
          paddingHorizontal: t.spacing.s3,
          paddingVertical: t.spacing.s3,
          gap: t.spacing.s1,
        },
        accent ? { borderTopWidth: 3, borderTopColor: accent } : null,
        style,
      ]}
    >
      <Eyebrow>{label}</Eyebrow>
      <Text
        variant="headline"
        tone={tone}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{ fontSize: 19, lineHeight: 24, fontWeight: '700', fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
  if (!onPress)
    return (
      <View style={{ flex: 1 }} accessible accessibilityLabel={accessibilityLabel ?? `${label}, ${value}`}>
        {body}
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? `${label}, ${value}`}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}
    >
      {body}
    </Pressable>
  );
}

/** Tiles side by side with an even gap. */
export function StatRow({ children }: { children: React.ReactNode }) {
  const t = useTheme();
  return <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>{children}</View>;
}

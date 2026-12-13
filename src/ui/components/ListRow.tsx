import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { Icon, IconTile } from '../icons';
import { useTheme } from '../theme';
import { Text } from './Text';

interface Props {
  title: string;
  subtitle?: string;
  /** Decorative: shown before the title, hidden from VoiceOver. */
  emoji?: string;
  /** An icon name from the app's icon set, drawn on a tinted tile. */
  icon?: string;
  iconColor?: string;
  /** Show a chevron: the row opens another screen. */
  chevron?: boolean;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}

export function ListRow({
  title,
  subtitle,
  emoji,
  icon,
  iconColor,
  chevron,
  left,
  right,
  onPress,
  accessibilityLabel,
}: Props) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s3,
        paddingVertical: t.spacing.s2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {left}
      {icon ? <IconTile name={icon} color={iconColor} size={34} /> : null}
      {emoji && !icon ? (
        <Text variant="callout" importantForAccessibility="no" accessibilityElementsHidden>
          {emoji}
        </Text>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant="callout" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" tone="secondary" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {chevron ? <Icon name="chevron-forward" size={18} tone="tertiary" /> : null}
    </Pressable>
  );
}

import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

import { useTheme } from '../theme';
import { categoryIconName } from './names';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'success' | 'warning' | 'danger' | 'onPrimary';

/** One icon from the app's single icon family. Decorative by default: the text beside it carries the meaning. */
export function Icon({
  name,
  size = 20,
  color,
  tone = 'primary',
  accessibilityLabel,
}: {
  name: IconName | string;
  size?: number;
  color?: string;
  tone?: Tone;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const c =
    color ??
    {
      primary: t.colors.text,
      secondary: t.colors.text2,
      tertiary: t.colors.text3,
      accent: t.colors.primary,
      success: t.colors.success,
      warning: t.colors.warning,
      danger: t.colors.danger,
      onPrimary: t.colors.onPrimary,
    }[tone];
  return (
    <Ionicons
      name={name as IconName}
      size={size}
      color={c}
      accessible={!!accessibilityLabel}
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      accessibilityElementsHidden={!accessibilityLabel}
    />
  );
}

/** A rounded tile with an icon tinted in a colour: the category's own colour, or the accent. */
export function IconTile({
  name,
  color,
  size = 36,
  iconSize,
}: {
  name: IconName | string;
  color?: string | null;
  size?: number;
  iconSize?: number;
}) {
  const t = useTheme();
  const c = color ?? t.colors.primary;
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.3),
        backgroundColor: `${c}26`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name={name} size={iconSize ?? Math.round(size * 0.52)} color={c} />
    </View>
  );
}

/** The category's icon on its colour. Unknown or no category gets a neutral question mark. */
export function CategoryIcon({
  category,
  size = 36,
}: {
  category: { id: string; name?: string | null; color?: string | null } | null | undefined;
  size?: number;
}) {
  const t = useTheme();
  return (
    <IconTile name={categoryIconName(category)} color={category?.color ?? t.colors.text3} size={size} />
  );
}

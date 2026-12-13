import { Pressable } from 'react-native';

import { Icon } from '../icons';
import { useTheme } from '../theme';
import { Text } from './Text';

interface Props {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  emoji?: string;
  /** Optional leading icon from the app's icon set (preferred over emoji). Decorative. */
  icon?: string;
  tone?: 'default' | 'warning' | 'danger' | 'success';
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

export function Chip({
  label,
  selected,
  onPress,
  emoji,
  icon,
  tone = 'default',
  accessibilityLabel,
  accessibilityHint,
}: Props) {
  const t = useTheme();
  const toneColor = {
    default: t.colors.primary,
    warning: t.colors.warning,
    danger: t.colors.danger,
    success: t.colors.success,
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityState={onPress ? { selected: !!selected } : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      hitSlop={6}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s1,
        minHeight: 44,
        paddingHorizontal: t.spacing.s3,
        borderRadius: t.radius.pill,
        borderWidth: 1,
        borderColor: selected ? toneColor : t.colors.border,
        backgroundColor: selected ? `${toneColor}22` : t.colors.surface2,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      {icon ? (
        <Icon
          name={icon}
          size={16}
          color={selected ? toneColor : tone !== 'default' ? toneColor : t.colors.text2}
        />
      ) : emoji ? (
        <Text importantForAccessibility="no" accessibilityElementsHidden>
          {emoji}
        </Text>
      ) : null}
      {/* Selected: the tint and border carry the colour, the label stays in body text for contrast. */}
      <Text
        variant="subhead"
        style={{
          color: selected ? t.colors.text : tone !== 'default' ? toneColor : t.colors.text,
          fontWeight: selected ? '600' : '400',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

import { Pressable } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

export function Banner({
  tone = 'info',
  title,
  line,
  onPress,
}: {
  tone?: 'info' | 'warn' | 'danger';
  title: string;
  line?: string;
  onPress?: () => void;
}) {
  const t = useTheme();
  const color = { info: t.colors.info, warn: t.colors.warning, danger: t.colors.danger }[tone];
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'alert'}
      accessibilityLabel={line ? `${title}. ${line}` : title}
      onPress={onPress}
      disabled={!onPress}
      style={{
        borderRadius: t.radius.r3,
        borderWidth: 1,
        borderColor: color,
        padding: t.spacing.s3,
        gap: t.spacing.s1,
        backgroundColor: t.colors.surface,
      }}
    >
      <Text variant="headline" style={{ color }}>
        {title}
      </Text>
      {line ? (
        <Text variant="subhead" tone="secondary">
          {line}
        </Text>
      ) : null}
    </Pressable>
  );
}

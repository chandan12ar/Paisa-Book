import { View } from 'react-native';

import { Icon } from '../icons';
import { useTheme } from '../theme';
import { Text } from './Text';

export type PillTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

/** A small, non-interactive status label on a tinted pill ("Paid", "Due", "Short ₹2,000"). */
export function StatusPill({ label, tone = 'neutral', icon }: { label: string; tone?: PillTone; icon?: string }) {
  const t = useTheme();
  const color = {
    neutral: t.colors.text2,
    accent: t.colors.primary,
    success: t.colors.success,
    warning: t.colors.warning,
    danger: t.colors.danger,
  }[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: t.spacing.s2,
        paddingVertical: 3,
        borderRadius: t.radius.pill,
        backgroundColor: tone === 'neutral' ? t.colors.surface2 : `${color}22`,
      }}
    >
      {icon ? <Icon name={icon} size={12} color={color} /> : null}
      <Text variant="caption" style={{ color, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

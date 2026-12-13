import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

/** Small upper-case label over a figure or a card ("SPENT", "DAILY SPENDING"), with an optional right-side item. */
export function Eyebrow({ children, right, color }: { children: string; right?: ReactNode; color?: string }) {
  const t = useTheme();
  const label = (
    <Text
      variant="caption"
      tone="secondary"
      numberOfLines={1}
      style={{
        textTransform: 'uppercase',
        letterSpacing: 0.8,
        fontWeight: '600',
        flexShrink: 1,
        ...(color ? { color } : {}),
      }}
    >
      {children}
    </Text>
  );
  if (!right) return label;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: t.spacing.s2 }}>
      {label}
      {right}
    </View>
  );
}

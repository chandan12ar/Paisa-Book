import type { ReactNode } from 'react';
import { View, type DimensionValue } from 'react-native';

import { useTheme } from '../../ui/theme';

/** A plain grey block standing in for text or a number while it loads. No shimmer: calm, and no motion. */
export function SkeletonBlock({
  width = '100%',
  height,
  flex,
}: {
  width?: DimensionValue;
  height: number;
  flex?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        { height, borderRadius: t.radius.r1, backgroundColor: t.colors.surface2 },
        flex ? { flex: 1 } : { width },
      ]}
    />
  );
}

/** Wraps skeleton cards as one VoiceOver stop that says "Loading". */
export function SkeletonCards({ children }: { children: ReactNode }) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityLabel="Loading"
      accessibilityState={{ busy: true }}
      testID="skeleton"
      style={{ gap: t.spacing.s4 }}
    >
      {children}
    </View>
  );
}

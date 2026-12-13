import { View } from 'react-native';

import { useTheme } from '../theme';

export function ProgressBar({ value, color, label }: { value: number; color?: string; label: string }) {
  const t = useTheme();
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={{ height: 8, borderRadius: 4, backgroundColor: t.colors.surface2, overflow: 'hidden' }}
    >
      <View
        style={{ width: `${v * 100}%`, height: '100%', borderRadius: 4, backgroundColor: color ?? t.colors.primary }}
      />
    </View>
  );
}

import * as Haptics from 'expo-haptics';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

type Kind = 'primary' | 'secondary' | 'ghost' | 'destructive';

interface Props {
  label: string;
  onPress: () => void;
  kind?: Kind;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
}

export function Button({ label, onPress, kind = 'primary', disabled, loading, accessibilityHint }: Props) {
  const t = useTheme();
  const bg = { primary: t.colors.primaryFill, secondary: t.colors.surface2, ghost: 'transparent', destructive: t.colors.danger }[kind];
  const fg = kind === 'primary' || kind === 'destructive' ? t.colors.onPrimary : kind === 'ghost' ? t.colors.primary : t.colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={() => {
        if (kind === 'primary') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg, borderRadius: t.radius.r3, opacity: disabled ? 0.4 : pressed ? 0.8 : 1 },
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text variant="headline" style={{ color: fg }}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { height: 50, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
});

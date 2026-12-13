import { Pressable, StyleSheet } from 'react-native';

import { useTabBarClearance } from '../layout';
import { useTheme } from '../theme';
import { Text } from './Text';

/** Floating "+" above the tab bar (section 14.3). Lifted clear of the floating iOS tab bar. */
export function Fab({ onPress, label = 'Add expense' }: { onPress: () => void; label?: string }) {
  const t = useTheme();
  const clearance = useTabBarClearance();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: t.colors.primaryFill,
          right: t.spacing.s4,
          bottom: clearance + t.spacing.s3,
          opacity: pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        },
      ]}
    >
      <Text
        style={{ color: t.colors.onPrimary, fontSize: 30, lineHeight: 34, fontWeight: '400' }}
        importantForAccessibility="no"
      >
        +
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
});

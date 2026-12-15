/**
 * Shown in place of a screen that failed to open, instead of a blank or frozen screen. Every route file
 * re-exports it as `ErrorBoundary` (expo-router picks it up), so one broken screen never takes the tabs with it.
 */
import type { ErrorBoundaryProps } from 'expo-router';
import { router } from 'expo-router';
import { View } from 'react-native';

import { safeLog } from '../security/privacy';
import { Button, Text } from './components';
import { useTheme } from './theme';

export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const t = useTheme();
  // The message only (never data): the error comes from our own code.
  safeLog('screen failed', String(error?.message ?? error).slice(0, 200));
  return (
    <View
      testID="screen-error"
      style={{ flex: 1, padding: 24, gap: 12, justifyContent: 'center', backgroundColor: t.colors.bg }}
    >
      <Text variant="title2">This screen could not open</Text>
      <Text tone="secondary">Your data is safe. Try again, or go back to the Dashboard.</Text>
      <Text tone="tertiary" variant="caption" numberOfLines={3}>
        {String(error?.message ?? error).slice(0, 160)}
      </Text>
      <Button label="Try again" onPress={() => void retry()} />
      <Button label="Go to Dashboard" kind="secondary" onPress={() => router.replace('/')} />
    </View>
  );
}

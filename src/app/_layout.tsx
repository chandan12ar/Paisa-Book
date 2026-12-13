import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { getRandomValues } from 'expo-crypto';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { setRandomSource } from '../core/ids';
import { db } from '../data/db';
import migrations from '../data/migrations/migrations';
import { seed } from '../data/seed';
import { LockGate } from '../features/lock/LockGate';
import { loadKeys } from '../security/keys';
import { safeLog } from '../security/privacy';
import { AppLifecycle } from '../features/app/AppLifecycle';
import { registerDataHooks } from '../data/services/hooks';
import { Text, ToastHost } from '../ui/components';
import { useTheme } from '../ui/theme';

// Secure randomness for ids and nonces comes from the OS (expo-crypto) before anything else runs.
setRandomSource((bytes) => getRandomValues(bytes));
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const t = useTheme();
  const { success, error } = useMigrations(db, migrations);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!success) return;
    (async () => {
      await loadKeys();
      await seed(db);
      registerDataHooks();
      setReady(true);
      await SplashScreen.hideAsync();
    })().catch((e: unknown) => safeLog('startup failed', String(e)));
  }, [success]);

  if (error) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: t.colors.bg }}>
        <Text variant="title2">Database update failed</Text>
        <Text tone="secondary">Your data is untouched. Restart the app; if this repeats, restore a backup.</Text>
      </View>
    );
  }
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={t.scheme === 'dark' ? DarkTheme : DefaultTheme}>
        <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
        <LockGate enabled>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="inbox" options={{ headerShown: true, title: 'Inbox', presentation: 'modal' }} />
            <Stack.Screen name="txn/new" options={{ headerShown: true, title: 'Add expense', presentation: 'modal' }} />
            <Stack.Screen name="txn/[id]" options={{ headerShown: true, title: 'Transaction' }} />
            <Stack.Screen name="txn/split" options={{ headerShown: true, title: 'Split', presentation: 'modal' }} />
            <Stack.Screen name="relay" options={{ headerShown: true, title: 'Auto-capture' }} />
            <Stack.Screen name="accounts/index" options={{ headerShown: true, title: 'Accounts' }} />
            <Stack.Screen name="accounts/edit" options={{ headerShown: true, title: 'Account', presentation: 'modal' }} />
            <Stack.Screen name="review" options={{ headerShown: true, title: 'To check' }} />
            <Stack.Screen name="import" options={{ headerShown: true, title: 'Import', presentation: 'modal' }} />
            <Stack.Screen name="emi/edit" options={{ headerShown: true, title: 'EMI or bill', presentation: 'modal' }} />
            <Stack.Screen name="emi/[id]" options={{ headerShown: true, title: 'EMI' }} />
            <Stack.Screen name="weekly" options={{ headerShown: true, title: 'Weekly review' }} />
            <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
            <Stack.Screen name="categories/index" options={{ headerShown: true, title: 'Categories' }} />
            <Stack.Screen name="categories/[id]" options={{ headerShown: true, title: 'Category' }} />
          </Stack>
          <AppLifecycle />
          <ToastHost />
        </LockGate>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}


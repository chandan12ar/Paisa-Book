import '../features/diag/install';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { getRandomValues } from 'expo-crypto';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { setRandomSource } from '../core/ids';
import { db } from '../data/db';
import migrations from '../data/migrations/migrations';
import { spendPolicy } from '../data/repos/transactions';
import { seed } from '../data/seed';
import { LockGate } from '../features/lock/LockGate';
import { loadKeys } from '../security/keys';
import { safeLog } from '../security/privacy';
import { AppLifecycle } from '../features/app/AppLifecycle';
import { AutoUpdate } from '../features/app/AutoUpdate';
import { QuickTagHost } from '../features/quicktag/QuickTagHost';
import { registerDataHooks } from '../data/services/hooks';
import { DialogHost, Text, ToastHost } from '../ui/components';
import { useFontsStore } from '../state/fonts-ready';
import { useTheme } from '../ui/theme';
import { FONT_FILES } from '../ui/theme/fonts';
import { WebSafeArea } from '../ui/WebSafeArea';
import { getJson, setJson, SETTING_KEYS } from '../data/repos/settings';
import type { AppDb } from '../data/types';
import { cleanPrefs, UI_PREFS_KEY, useUiStore } from '../state/ui-store';

// Secure randomness for ids and nonces comes from the OS (expo-crypto) before anything else runs.
setRandomSource((bytes) => getRandomValues(bytes));
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const t = useTheme();
  const navTheme = useMemo(() => {
    const baseTheme = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
    return {
      ...baseTheme,
      colors: {
        ...baseTheme.colors,
        primary: t.colors.primary,
        background: t.colors.bg,
        card: t.colors.bg,
        text: t.colors.text,
        border: t.colors.border,
        notification: t.colors.gold,
      },
    };
  }, [t]);
  const [fontsLoaded] = useFonts(FONT_FILES);
  useEffect(() => {
    if (fontsLoaded) useFontsStore.getState().setReady(true);
  }, [fontsLoaded]);
  const { success, error } = useMigrations(db, migrations);
  const [ready, setReady] = useState(false);
  const [startError, setStartError] = useState(false);
  const lockEnabled = useUiStore((s) => s.lockEnabled);

  useEffect(() => {
    if (!success) return;
    (async () => {
      await loadKeys();
      await seed(db);
      useUiStore.getState().hydrate(cleanPrefs(await getJson(db as unknown as AppDb, UI_PREFS_KEY, {})));
      spendPolicy.countEmis = (await getJson(db as unknown as AppDb, SETTING_KEYS.countEmisAsSpend, false)) === true;
      // Save display and lock preferences whenever they change.
      useUiStore.subscribe((s, prev) => {
        if (s.themePref === prev.themePref && s.privacyMode === prev.privacyMode && s.lockEnabled === prev.lockEnabled)
          return;
        void setJson(db as unknown as AppDb, UI_PREFS_KEY, {
          themePref: s.themePref,
          privacyMode: s.privacyMode,
          lockEnabled: s.lockEnabled,
        }).catch((e: unknown) => safeLog('prefs save failed', String(e)));
      });
      registerDataHooks();
      setReady(true);
      await SplashScreen.hideAsync();
    })().catch((e: unknown) => {
      safeLog('startup failed', String(e));
      setStartError(true);
      void SplashScreen.hideAsync();
    });
  }, [success]);

  if (error || startError) {
    return (
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: t.colors.bg }}
      >
        <Text variant="title2">{error ? 'Database update failed' : 'Paisa Book could not start'}</Text>
        <Text tone="secondary">Your data is untouched. Restart the app; if this repeats, restore a backup.</Text>
      </View>
    );
  }
  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <WebSafeArea>
        <ThemeProvider value={navTheme}>
          <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
          <LockGate enabled={lockEnabled}>
            <Stack screenOptions={{ headerShown: false }}>
              <Stack.Screen name="(tabs)" />
              <Stack.Screen name="inbox" options={{ headerShown: true, title: 'Inbox', presentation: 'modal' }} />
              <Stack.Screen
                name="txn/new"
                options={{ headerShown: true, title: 'Add expense', presentation: 'modal' }}
              />
              <Stack.Screen name="txn/[id]" options={{ headerShown: true, title: 'Transaction' }} />
              <Stack.Screen name="txn/split" options={{ headerShown: true, title: 'Split', presentation: 'modal' }} />
              <Stack.Screen name="relay" options={{ headerShown: true, title: 'Auto-capture' }} />
              <Stack.Screen name="accounts/index" options={{ headerShown: true, title: 'Accounts' }} />
              <Stack.Screen
                name="accounts/edit"
                options={{ headerShown: true, title: 'Account', presentation: 'modal' }}
              />
              <Stack.Screen name="review" options={{ headerShown: true, title: 'To check' }} />
              <Stack.Screen
                name="import"
                options={{ headerShown: true, title: 'Import old data', presentation: 'modal' }}
              />
              <Stack.Screen
                name="emi/edit"
                options={{ headerShown: true, title: 'EMI or bill', presentation: 'modal' }}
              />
              <Stack.Screen name="emi/[id]" options={{ headerShown: true, title: 'EMI' }} />
              <Stack.Screen name="weekly" options={{ headerShown: true, title: 'Weekly review' }} />
              <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications' }} />
              <Stack.Screen name="categories/index" options={{ headerShown: true, title: 'Categories' }} />
              <Stack.Screen name="categories/[id]" options={{ headerShown: true, title: 'Category' }} />
              <Stack.Screen
                name="money/lend"
                options={{ headerShown: true, title: 'Lent or borrowed', presentation: 'modal' }}
              />
              <Stack.Screen
                name="money/goal"
                options={{ headerShown: true, title: 'New goal', presentation: 'modal' }}
              />
              <Stack.Screen name="emis" options={{ headerShown: true, title: 'EMIs and bills' }} />
              <Stack.Screen name="insights" options={{ headerShown: true, title: 'Intelligence' }} />
              <Stack.Screen name="backup" options={{ headerShown: true, title: 'Backup' }} />
              <Stack.Screen name="data" options={{ headerShown: true, title: 'Data and privacy' }} />
            </Stack>
            <AppLifecycle />
            <AutoUpdate />
            <QuickTagHost />
            <ToastHost />
            <DialogHost />
          </LockGate>
        </ThemeProvider>
      </WebSafeArea>
    </GestureHandlerRootView>
  );
}

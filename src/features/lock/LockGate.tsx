/**
 * Lock gate: nothing is rendered until the user unlocks (device passcode in Expo Go).
 * Relocks after DEFAULTS.lockTimeoutSeconds in the background; shows a privacy cover when inactive
 * so the app switcher never shows amounts.
 */
import { BlurView } from 'expo-blur';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';

import { APP_NAME } from '../../config/app';
import { authenticate, shouldRelock } from '../../security/lock';
import { useUiStore } from '../../state/ui-store';
import { Button, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export function LockGate({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const t = useTheme();
  const locked = useUiStore((s) => s.locked);
  const setLocked = useUiStore((s) => s.setLocked);
  const [inactive, setInactive] = useState(false);
  const backgroundedAt = useRef<number | null>(null);

  const unlock = useCallback(async () => {
    if (await authenticate()) setLocked(false);
  }, [setLocked]);

  useEffect(() => {
    if (!enabled) {
      setLocked(false);
      return;
    }
    void unlock();
  }, [enabled, setLocked, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setInactive(state !== 'active');
      if (state === 'background') backgroundedAt.current = Date.now();
      if (state === 'active' && enabled && shouldRelock(backgroundedAt.current, Date.now())) {
        setLocked(true);
        void unlock();
      }
      if (state === 'active') backgroundedAt.current = null;
    });
    return () => sub.remove();
  }, [enabled, setLocked, unlock]);

  if (enabled && locked) {
    return (
      <View
        style={[styles.fill, styles.center, { backgroundColor: t.colors.bg, gap: t.spacing.s4, padding: t.spacing.s6 }]}
      >
        <Text variant="largeTitle">{APP_NAME}</Text>
        <Text tone="secondary">Locked</Text>
        <Button label="Unlock" onPress={() => void unlock()} />
      </View>
    );
  }

  return (
    <View style={styles.fill}>
      {children}
      {inactive ? <BlurView intensity={60} tint={t.scheme} style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});

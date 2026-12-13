import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { refreshSchedules } from '../../data/services/emi';
import { syncNotifications } from '../../notify/scheduler';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged, useDataStore } from '../../state/data-store';
import { useUiStore } from '../../state/ui-store';
import { useRelayAutoSync } from '../relay/useRelayAutoSync';

/** Only our own screens can be opened from a notification tap. */
const ALLOWED = new Set(['/emis', '/weekly', '/review', '/activity', '/relay']);

/**
 * Background upkeep while the app is open and unlocked: relay pull, EMI schedule/status moves,
 * and the local notification window (rebuilt a moment after any data change).
 */
export function AppLifecycle() {
  const locked = useUiStore((s) => s.locked);
  const version = useDataStore((s) => s.version);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useRelayAutoSync();

  useEffect(() => {
    if (locked) return;
    const upkeep = () => {
      void (async () => {
        try {
          const ctx = appCtx();
          const r = await refreshSchedules(ctx);
          if (r.created || r.changed) notifyDataChanged();
          await syncNotifications(ctx);
        } catch (e) {
          safeLog('upkeep failed', String(e));
        }
      })();
    };
    upkeep();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') upkeep();
    });
    return () => sub.remove();
  }, [locked]);

  useEffect(() => {
    if (locked || version === 0) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void syncNotifications(appCtx()), 2000);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [version, locked]);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const url = r.notification.request.content.data?.url;
      if (typeof url === 'string' && ALLOWED.has(url)) router.push(url as '/emis');
    });
    return () => sub.remove();
  }, []);

  return null;
}

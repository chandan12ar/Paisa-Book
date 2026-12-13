import { useEffect } from 'react';
import { AppState } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { syncRelay } from '../../relay/manager';
import { notifyDataChanged } from '../../state/data-store';
import { safeLog } from '../../security/privacy';
import { useUiStore } from '../../state/ui-store';

/** Sync on launch, on foreground and every 60 s while the app is open and unlocked (CLAUDE.md §12). */
export function useRelayAutoSync(onSynced?: () => void): void {
  const locked = useUiStore((s) => s.locked);
  useEffect(() => {
    if (locked) return;
    let active = AppState.currentState === 'active';
    const run = () => {
      if (!active) return;
      syncRelay(appCtx())
        .then((r) => {
          if (r.received) {
            notifyDataChanged();
            onSynced?.();
          }
        })
        .catch((e: unknown) => safeLog('auto sync failed', String(e)));
    };
    run();
    const timer = setInterval(run, 60_000);
    const sub = AppState.addEventListener('change', (s) => {
      active = s === 'active';
      if (active) run();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [locked, onSynced]);
}

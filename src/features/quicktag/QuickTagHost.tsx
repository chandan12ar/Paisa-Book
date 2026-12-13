import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { quickTagQueueIds } from '../../data/services/quick-tag';
import { safeLog } from '../../security/privacy';
import { useDataStore } from '../../state/data-store';
import { useQuickTagStore } from '../../state/quicktag-store';
import { useUiStore } from '../../state/ui-store';
import { QuickTagSheet } from './QuickTagSheet';

/**
 * Opens Quick tag on its own when the app is open (launch, back to the foreground, or a relay pull that
 * just brought payments in) and new captured payments are waiting. Each payment opens it at most once a
 * session; "Tag now" on Activity opens it on demand. Any failure just means no sheet: it never blocks.
 */
export function QuickTagHost() {
  const locked = useUiStore((s) => s.locked);
  const version = useDataStore((s) => s.version);
  const [ids, setIds] = useState<string[]>([]);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const open = ids.length > 0;
  const checking = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const check = useCallback(async (manual: boolean) => {
    if (checking.current || useUiStore.getState().locked) return;
    checking.current = true;
    try {
      const { shown, markShown } = useQuickTagStore.getState();
      const found = await quickTagQueueIds(appCtx(), new Date(), manual ? new Set() : shown);
      if (found.length) {
        markShown(found);
        setIds((prev) => (prev.length ? prev : found)); // never swap the sheet's list while it is open
      }
    } catch (e) {
      safeLog('quick tag check failed', String(e));
    } finally {
      checking.current = false;
    }
  }, []);

  // Automatic: on unlock, on foreground and after data changes (a relay pull), shortly after things settle.
  useEffect(() => {
    if (locked || !active || open) return;
    const timer = setTimeout(() => void check(false), 600);
    return () => clearTimeout(timer);
  }, [locked, active, open, version, check]);

  // On demand ("Tag now" on Activity): only a new request opens it, not the sheet closing.
  useEffect(
    () =>
      useQuickTagStore.subscribe((s, prev) => {
        if (s.manualRequest !== prev.manualRequest) void check(true);
      }),
    [check],
  );

  const close = useCallback(() => setIds([]), []);
  if (!open || locked) return null;
  return <QuickTagSheet key={ids.join(',')} ids={ids} onClose={close} />;
}

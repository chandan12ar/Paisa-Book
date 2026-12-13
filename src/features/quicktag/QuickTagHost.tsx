import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { appCtx } from '../../data/app-ctx';
import { quickTagQueueIds } from '../../data/services/quick-tag';
import { safeLog } from '../../security/privacy';
import { useDataStore } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useQuickTagStore } from '../../state/quicktag-store';
import { useUiStore } from '../../state/ui-store';
import { QuickTagSheet } from './QuickTagSheet';

/**
 * Opens Quick tag on its own when the app is open (launch, back to the foreground, or a relay pull that
 * just brought payments in) and new captured payments are waiting. Each payment opens it at most once a
 * session; "Tag now" on Activity opens it on demand (queued if a check is already running). An automatic
 * check that fails just means no sheet; a "Tag now" that fails says so in a toast. It never blocks.
 */
export function QuickTagHost() {
  const locked = useUiStore((s) => s.locked);
  const version = useDataStore((s) => s.version);
  const [ids, setIds] = useState<string[]>([]);
  const [active, setActive] = useState(AppState.currentState === 'active');
  const open = ids.length > 0;
  const checking = useRef(false);
  /** A "Tag now" that came in while a check was running: run it as soon as that check ends. */
  const queuedManual = useRef(false);
  /** What the sheet has open right now (state updates are async; this is read inside the check). */
  const openIds = useRef<string[]>([]);

  useEffect(() => {
    openIds.current = ids;
  }, [ids]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  const check = useCallback(async (manual: boolean) => {
    if (checking.current) {
      if (manual) queuedManual.current = true;
      return;
    }
    checking.current = true;
    let runManual = manual;
    try {
      for (;;) {
        if (useUiStore.getState().locked) break;
        try {
          const { shown, markShown } = useQuickTagStore.getState();
          const found = await quickTagQueueIds(appCtx(), new Date(), runManual ? new Set() : shown);
          // Never swap the sheet's list while it is open, and only count as shown what actually opens.
          if (found.length && openIds.current.length === 0) {
            openIds.current = found;
            markShown(found);
            setIds(found);
          }
        } catch (e) {
          safeLog('quick tag check failed', String(e));
          if (runManual) showToast('Could not open Quick tag. Try again.');
        }
        if (!queuedManual.current) break;
        queuedManual.current = false;
        runManual = true;
      }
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

  const close = useCallback(() => {
    openIds.current = [];
    setIds([]);
  }, []);
  if (!open || locked) return null;
  return <QuickTagSheet key={ids.join(',')} ids={ids} onClose={close} />;
}

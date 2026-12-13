/**
 * Web app: checks for a newer build when the app opens and whenever it comes back to the screen, then reloads
 * into it. After the reload a toast says which version is now running. It only reloads on one of the five tab
 * screens, so a half-filled form is never lost: if a newer build turns up mid-form, it waits until he is back
 * on a tab.
 */
import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';

import { fetchLiveVersion, isNewer, RUNNING_BUILD, RUNNING_LABEL } from '../../net/app-update';
import { safeLog } from '../../security/privacy';
import { showToast } from '../../state/toast-store';

const JUST_UPDATED = 'paisabook.justUpdated';
/** The build we last reloaded for. If the reload still runs an older build (a stale cache), we don't loop. */
const TRIED_BUILD = 'paisabook.triedBuild';
/** At most one check a minute, so flicking between apps doesn't keep asking. */
const MIN_GAP_MS = 60_000;
const TAB_PATHS = new Set(['/', '/activity', '/emis', '/insights', '/more']);

function alreadyTried(build: string): boolean {
  try {
    return sessionStorage.getItem(TRIED_BUILD) === build;
  } catch {
    return false;
  }
}

function reloadIntoNewBuild(build: string): void {
  try {
    sessionStorage.setItem(JUST_UPDATED, '1');
    sessionStorage.setItem(TRIED_BUILD, build);
  } catch {
    // Private mode: no toast afterwards, the update still happens.
  }
  window.location.reload();
}

export function AutoUpdate(): null {
  const pathname = usePathname();
  const onTab = useRef(true);
  /** Build id of a newer build waiting for him to be back on a tab. */
  const pending = useRef<string | null>(null);

  useEffect(() => {
    onTab.current = TAB_PATHS.has(pathname);
    if (pending.current && onTab.current) reloadIntoNewBuild(pending.current);
  }, [pathname]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(JUST_UPDATED)) {
        sessionStorage.removeItem(JUST_UPDATED);
        if (sessionStorage.getItem(TRIED_BUILD) === RUNNING_BUILD) showToast(`Updated to ${RUNNING_LABEL}`);
      }
    } catch {
      // ignore
    }

    let last = 0;
    let busy = false;
    const check = async () => {
      const now = Date.now();
      if (busy || pending.current || now - last < MIN_GAP_MS) return;
      busy = true;
      last = now;
      try {
        const live = await fetchLiveVersion();
        if (!live || !isNewer(RUNNING_BUILD, live)) return;
        if (alreadyTried(live.build)) {
          safeLog('update check', 'reload did not bring the newer build in; trying again next session');
          return;
        }
        pending.current = live.build;
        if (onTab.current) reloadIntoNewBuild(live.build);
      } catch (e) {
        safeLog('update check failed', String(e));
      } finally {
        busy = false;
      }
    };
    void check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  return null;
}

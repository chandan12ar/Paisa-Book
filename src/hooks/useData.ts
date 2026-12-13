import { useCallback, useEffect, useRef, useState } from 'react';

import { appCtx } from '../data/app-ctx';
import type { RepoCtx } from '../data/types';
import { safeLog } from '../security/privacy';
import { useDataStore } from '../state/data-store';

export interface DataResult<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

interface State<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
}

/** Runs a repo query and re-runs it whenever data changes anywhere in the app (old data stays while reloading). */
export function useData<T>(loader: (ctx: RepoCtx) => Promise<T>, deps: unknown[] = []): DataResult<T> {
  const version = useDataStore((s) => s.version);
  const [state, setState] = useState<State<T>>({ data: undefined, loading: true, error: null });
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);

  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    let alive = true;
    loaderRef
      .current(appCtx())
      .then((data) => alive && setState({ data, loading: false, error: null }))
      .catch((e: unknown) => {
        safeLog('query failed', String(e));
        if (alive) setState((s) => ({ ...s, loading: false, error: 'Could not load this. Pull to try again.' }));
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, tick, ...deps]);

  const reload = useCallback(() => setTick((x) => x + 1), []);
  return { ...state, reload };
}

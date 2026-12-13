import { useEffect } from 'react';

import { countUntagged } from '../../data/services/quick-tag';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';

/** Captured payments still waiting for a Quick tag. 0 while loading; if the query fails the badge stays
 * hidden (0) but the failure is logged rather than lost. */
export function useUntaggedCount(): number {
  const { data, error } = useData((ctx) => countUntagged(ctx), []);
  useEffect(() => {
    if (error) safeLog('untagged count failed', error);
  }, [error]);
  return data ?? 0;
}

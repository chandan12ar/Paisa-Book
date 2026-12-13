import { useMemo } from 'react';

import { listAccounts, type AccountView } from '../data/repos/accounts';
import { useData } from './useData';

export function useAccounts(includeArchived = false): {
  list: AccountView[];
  byId: Map<string, AccountView>;
  reload: () => void;
} {
  const { data, reload } = useData((ctx) => listAccounts(ctx, { includeArchived: true }), []);
  return useMemo(() => {
    const all = data ?? [];
    return {
      list: includeArchived ? all : all.filter((a) => !a.archived),
      byId: new Map(all.map((a) => [a.id, a])),
      reload,
    };
  }, [data, includeArchived, reload]);
}

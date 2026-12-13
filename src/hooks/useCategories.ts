import { useMemo } from 'react';

import { listCategories, type CategoryRow } from '../data/repos/categories';
import { useData } from './useData';

export function useCategories(includeHidden = false): { list: CategoryRow[]; byId: Map<string, CategoryRow> } {
  const { data } = useData((ctx) => listCategories(ctx.db, { includeHidden: true }), []);
  return useMemo(() => {
    const all = data ?? [];
    return { list: includeHidden ? all : all.filter((c) => !c.hidden), byId: new Map(all.map((c) => [c.id, c])) };
  }, [data, includeHidden]);
}

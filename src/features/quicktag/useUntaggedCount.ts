import { countUntagged } from '../../data/services/quick-tag';
import { useData } from '../../hooks/useData';

/** Captured payments still waiting for a Quick tag (0 while loading or if the query fails). */
export function useUntaggedCount(): number {
  const { data } = useData((ctx) => countUntagged(ctx), []);
  return data ?? 0;
}

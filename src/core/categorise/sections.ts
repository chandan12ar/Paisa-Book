/**
 * How the Categories settings screen lays out the list: one section per group (in the shipped group order,
 * then the user's own, then anything else), hidden categories together at the end. Pure: no React.
 */
import { CATEGORY_GROUPS } from './defaults';

export interface SectionCategory {
  id: string;
  group: string;
  hidden: boolean;
  sortOrder: number;
}

export interface CategorySection<C> {
  key: string;
  title: string;
  items: C[];
}

export const YOURS_GROUP = 'Yours';
export const HIDDEN_SECTION = 'Hidden';

/** Sections in display order; items keep the order they came in (callers pass them sorted by sortOrder). */
export function categorySections<C extends SectionCategory>(cats: readonly C[]): CategorySection<C>[] {
  const order: string[] = [...CATEGORY_GROUPS, YOURS_GROUP];
  const byGroup = new Map<string, C[]>();
  const hidden: C[] = [];
  for (const c of cats) {
    if (c.hidden) {
      hidden.push(c);
      continue;
    }
    if (!order.includes(c.group)) order.push(c.group);
    byGroup.set(c.group, [...(byGroup.get(c.group) ?? []), c]);
  }
  const out: CategorySection<C>[] = order
    .filter((g) => byGroup.has(g))
    .map((g) => ({ key: `g:${g}`, title: g, items: byGroup.get(g)! }));
  if (hidden.length) out.push({ key: 'hidden', title: HIDDEN_SECTION, items: hidden });
  return out;
}

/**
 * Moves one category up or down past its neighbour in the same section, keeping everything else where it
 * is in the overall order (pickers follow the overall order). Returns the full new order of ids, or null
 * when it cannot move (first or last in its section, or unknown).
 */
export function moveWithinSection<C extends SectionCategory>(
  cats: readonly C[],
  id: string,
  delta: -1 | 1,
): string[] | null {
  const section = categorySections(cats).find((s) => s.items.some((c) => c.id === id));
  if (!section) return null;
  const at = section.items.findIndex((c) => c.id === id);
  const neighbour = section.items[at + delta];
  if (!neighbour) return null;
  const ids = cats.map((c) => c.id);
  const a = ids.indexOf(id);
  const b = ids.indexOf(neighbour.id);
  ids[a] = neighbour.id;
  ids[b] = id;
  return ids;
}

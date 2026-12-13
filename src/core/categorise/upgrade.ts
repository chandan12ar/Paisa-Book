/**
 * Pure helpers for the Dec 2026 category set upgrade (src/data/services/category-upgrade.ts runs them on the
 * phone's data). No database here: order planning and the learned-model merge are plain functions.
 */
import type { BayesModel } from './bayes';
import { DEFAULT_CATEGORIES, SYSTEM_CATEGORY_IDS } from './defaults';

/** Bumped when the default set changes in a way existing installs must be moved to (one-time steps). */
export const CATEGORY_SET_VERSION = 3;

/** Set version 2 added his own list (Dec 2026); version 3 added Futsal as its own category. */
export const FIRST_OWNER_SET_VERSION = 2;

/** The default order before Dec 2026 (seed wrote sortOrder = index). Frozen: never edit. */
export const LEGACY_DEFAULT_ORDER: readonly string[] = [
  'cat_food_self',
  'cat_food_family',
  'cat_food_friends',
  'cat_rent',
  'cat_utilities',
  'cat_essentials',
  'cat_travel',
  'cat_fuel',
  'cat_recharge',
  'cat_shopping',
  'cat_entertainment',
  'cat_gifts',
  'cat_health',
  'cat_ai_subs',
  'cat_electronics',
  'cat_savings',
  'cat_emi',
  'cat_income',
  'cat_people',
  'cat_other',
];

/** The visible default order of set version 2 (written as 10, 20, 30…). Frozen: never edit. */
export const V2_DEFAULT_ORDER: readonly string[] = [
  'cat_food_self',
  'cat_food_family',
  'cat_food_friends',
  'cat_recharge',
  'cat_ai_subs',
  'cat_bangalore',
  'cat_rent',
  'cat_utilities',
  'cat_essentials',
  'cat_travel',
  'cat_shopping',
  'cat_entertainment',
  'cat_gifts',
  'cat_health',
  'cat_electronics',
  'cat_savings',
  'cat_emi',
  'cat_vehicle',
  'cat_gym',
  'cat_mysore_home',
  'cat_shimoga_home',
  'cat_appa',
  'cat_people',
  'cat_income',
  'cat_other',
];

export interface OrderRow {
  id: string;
  sortOrder: number;
}

const NEW_INDEX = new Map(DEFAULT_CATEGORIES.map((c, i) => [c.id, i]));
const OLD_INDEX = new Map(LEGACY_DEFAULT_ORDER.map((id, i) => [id, i]));
const V2_INDEX = new Map(V2_DEFAULT_ORDER.map((id, i) => [id, i]));
const HIDDEN_DEFAULTS = new Set(DEFAULT_CATEGORIES.filter((c) => c.hidden).map((c) => c.id));
/** Default categories that did not exist before this set (seed has just added them). */
export const ADDED_CATEGORY_IDS: readonly string[] = DEFAULT_CATEGORIES.filter(
  (c) => !OLD_INDEX.has(c.id) && !c.hidden,
).map((c) => c.id);
/** Default categories that set version 2 did not have (Futsal). */
export const ADDED_SINCE_V2_IDS: readonly string[] = DEFAULT_CATEGORIES.filter(
  (c) => !V2_INDEX.has(c.id) && !c.hidden,
).map((c) => c.id);

/**
 * True when no built-in has been moved by hand: every one still sits at the index seed gave it, either in
 * the old default order, in the version 2 order as the upgrade wrote it (10, 20, 30…), or (fresh install, or
 * just added) in the new one. The Categories screen also writes 10, 20, 30…, so a manual reorder shows up here
 * unless it lands exactly on the version 2 order. Folded-away categories (Fuel) are left out: they always go last.
 */
export function isPristineOrder(rows: readonly OrderRow[]): boolean {
  return rows.every((r) => {
    if (!NEW_INDEX.has(r.id) || HIDDEN_DEFAULTS.has(r.id)) return true;
    const v2 = V2_INDEX.get(r.id);
    return (
      r.sortOrder === OLD_INDEX.get(r.id) ||
      r.sortOrder === NEW_INDEX.get(r.id) ||
      (v2 != null && r.sortOrder === (v2 + 1) * 10)
    );
  });
}

function currentOrder(rows: readonly OrderRow[]): string[] {
  return [...rows]
    .sort(
      (a, b) =>
        a.sortOrder - b.sortOrder ||
        (NEW_INDEX.get(a.id) ?? Number.MAX_SAFE_INTEGER) - (NEW_INDEX.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
        a.id.localeCompare(b.id),
    )
    .map((r) => r.id);
}

/**
 * The order to write once, on upgrade. Untouched installs get the new default order (his own categories
 * after the built-ins, as before). If he has arranged them himself, his order stays and the categories new
 * since the version he was on go just before People / Income / Other. Folded-away categories (Fuel) always go last.
 */
export function planCategoryOrder(rows: readonly OrderRow[], fromVersion = 0): string[] {
  const present = new Set(rows.map((r) => r.id));
  const current = currentOrder(rows);
  const hiddenTail = DEFAULT_CATEGORIES.filter((c) => c.hidden && present.has(c.id)).map((c) => c.id);
  if (isPristineOrder(rows)) {
    const defaults = DEFAULT_CATEGORIES.filter((c) => !c.hidden && present.has(c.id)).map((c) => c.id);
    const others = current.filter((id) => !NEW_INDEX.has(id));
    return [...defaults, ...others, ...hiddenTail];
  }
  const since = fromVersion >= FIRST_OWNER_SET_VERSION ? ADDED_SINCE_V2_IDS : ADDED_CATEGORY_IDS;
  const added = since.filter((id) => present.has(id));
  const base = current.filter((id) => !added.includes(id) && !HIDDEN_DEFAULTS.has(id));
  const at = base.findIndex((id) => (SYSTEM_CATEGORY_IDS as readonly string[]).includes(id));
  const cut = at < 0 ? base.length : at;
  return [...base.slice(0, cut), ...added, ...base.slice(cut), ...hiddenTail];
}

/** Moves everything the learner knows about `from` onto `to` (counts add up). Returns a new model. */
export function mergeBayesCategory(model: BayesModel, from: string, to: string): BayesModel {
  if (from === to) return model;
  const out: BayesModel = {
    v: model.v,
    docs: { ...model.docs },
    tokens: Object.fromEntries(Object.entries(model.tokens).map(([k, v]) => [k, { ...v }])),
    totals: { ...model.totals },
    vocab: { ...model.vocab },
  };
  if (out.docs[from] != null) {
    out.docs[to] = (out.docs[to] ?? 0) + out.docs[from]!;
    delete out.docs[from];
  }
  if (out.totals[from] != null) {
    out.totals[to] = (out.totals[to] ?? 0) + out.totals[from]!;
    delete out.totals[from];
  }
  const bag = out.tokens[from];
  if (bag) {
    const into = (out.tokens[to] ??= {});
    for (const [tok, n] of Object.entries(bag)) into[tok] = (into[tok] ?? 0) + n;
    delete out.tokens[from];
  }
  return out;
}

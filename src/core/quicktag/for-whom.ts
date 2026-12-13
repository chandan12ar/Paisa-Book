/**
 * "For whom" on a payment: Self, Family, Friends or Other (null = not tagged). Works with any category.
 * The three v15 food categories (Food – Self / Family / Friends) already carry a "for whom" in their name,
 * so the helpers here keep the two in step: Food + Family picks "Food – Family", and "Food – Friends" alone
 * means "for friends". Pure: no React, no database.
 */
export const FOR_WHOM = ['self', 'family', 'friends', 'other'] as const;
export type ForWhom = (typeof FOR_WHOM)[number];

export const FOR_WHOM_LABELS: Record<ForWhom, string> = {
  self: 'Self',
  family: 'Family',
  friends: 'Friends',
  other: 'Other',
};

export function isForWhom(x: unknown): x is ForWhom {
  return typeof x === 'string' && (FOR_WHOM as readonly string[]).includes(x);
}

const WHO_WORDS: Record<string, ForWhom> = {
  self: 'self',
  me: 'self',
  myself: 'self',
  mine: 'self',
  family: 'family',
  fam: 'family',
  home: 'family',
  friends: 'friends',
  friend: 'friends',
  other: 'other',
  others: 'other',
  'someone else': 'other',
};

/** Reads what a Shortcut or a person typed ("Family", "friend", "Me"). Anything else is null. */
export function parseForWhom(input: unknown): ForWhom | null {
  if (typeof input !== 'string') return null;
  return WHO_WORDS[input.trim().toLowerCase().replace(/\s+/g, ' ')] ?? null;
}

export interface CategoryLike {
  id: string;
  name: string;
  hidden?: boolean;
}

const norm = (s: string) => s.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

/** "Utilities (Bills)" → ["utilities", "bills"]; "Food – Self" → ["food", "self"]. */
function tokens(name: string): string[] {
  return norm(name)
    .split(/\s*[-/()&]\s*/)
    .map((x) => x.trim())
    .filter(Boolean);
}

const VARIANTS = new Set<ForWhom>(['self', 'family', 'friends']);

/** The person a category's own name is for ("Food – Family" → family), if any. */
export function forWhomFromCategoryName(name: string): ForWhom | null {
  for (const tk of tokens(name)) if (VARIANTS.has(tk as ForWhom)) return tk as ForWhom;
  return null;
}

/** Name without its "for whom" part: "Food – Friends" → "food". Categories sharing a base are one choice. */
export function categoryBase(name: string): string {
  const v = forWhomFromCategoryName(name);
  if (!v) return norm(name);
  return tokens(name)
    .filter((tk) => tk !== v)
    .join(' ');
}

/** Display label for a base: "Food – Self" → "Food"; other names unchanged. */
export function baseLabel(name: string): string {
  if (!forWhomFromCategoryName(name)) return name;
  return name.split(/\s*[–—-]\s*/)[0]!.trim() || name;
}

/**
 * Keeps category and "for whom" consistent: a Food – Self entry tagged Family becomes Food – Family, and a
 * Food – Friends entry with no tag is "for friends". Other categories are left as they are.
 */
export function alignCategoryFor(
  categoryId: string | null,
  forWhom: ForWhom | null,
  cats: readonly CategoryLike[],
): { categoryId: string | null; forWhom: ForWhom | null } {
  const c = categoryId ? cats.find((x) => x.id === categoryId) : undefined;
  if (!c) return { categoryId, forWhom };
  const variant = forWhomFromCategoryName(c.name);
  if (!variant) return { categoryId, forWhom };
  if (forWhom == null) return { categoryId, forWhom: variant };
  if (forWhom === variant || forWhom === 'other') return { categoryId, forWhom };
  const base = categoryBase(c.name);
  const sibling = cats.find(
    (x) => !x.hidden && categoryBase(x.name) === base && forWhomFromCategoryName(x.name) === forWhom,
  );
  return { categoryId: sibling?.id ?? categoryId, forWhom };
}

const ALIASES: Record<string, string> = {
  groceries: 'daily essentials',
  grocery: 'daily essentials',
  bills: 'utilities',
  bill: 'utilities',
  fuel: 'vehicle',
  petrol: 'vehicle',
  diesel: 'vehicle',
  medicine: 'health',
  doctor: 'health',
  movies: 'entertainment',
  emi: 'loans',
  emis: 'loans',
  loan: 'loans',
  football: 'futsal',
  turf: 'futsal',
};

/**
 * Finds the category a Shortcut named ("Food", "Bills", "Daily Essentials" or a category id). Returns null
 * when nothing fits, so the automatic guess stays. With a "for whom", Food picks the matching food category.
 */
export function resolveCategory(
  input: string | null | undefined,
  forWhom: ForWhom | null,
  cats: readonly CategoryLike[],
): string | null {
  if (!input) return null;
  const raw = input.trim();
  const byId = cats.find((c) => c.id === raw);
  if (byId) return alignCategoryFor(byId.id, forWhom, cats).categoryId;
  let s = norm(raw);
  if (!s) return null;
  s = ALIASES[s] ?? s;
  const visible = [...cats.filter((c) => !c.hidden), ...cats.filter((c) => c.hidden)];
  const exact = visible.find((c) => norm(c.name) === s);
  if (exact) return alignCategoryFor(exact.id, forWhom, cats).categoryId;
  const words = s.split(' ');
  const hits = visible.filter((c) =>
    tokens(c.name).some((tk) => {
      if (tk === s) return true;
      const tw = tk.split(' ');
      return words.every((w) => tw.includes(w));
    }),
  );
  if (!hits.length) return null;
  const pick =
    (forWhom && hits.find((c) => forWhomFromCategoryName(c.name) === forWhom)) ||
    hits.find((c) => forWhomFromCategoryName(c.name) === 'self') ||
    hits[0]!;
  return alignCategoryFor(pick.id, forWhom, cats).categoryId;
}

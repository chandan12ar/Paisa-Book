import type { BayesModel } from '../../core/categorise/bayes';

/** Moves `id` by `delta` places, clamped to the list. Returns a new array. */
export function moveItem(ids: readonly string[], id: string, delta: number): string[] {
  const out = [...ids];
  const from = out.indexOf(id);
  if (from < 0) return out;
  const to = Math.max(0, Math.min(out.length - 1, from + delta));
  if (to === from) return out;
  out.splice(from, 1);
  out.splice(to, 0, id);
  return out;
}

/** How many confirmed examples the learner has per category, plus the total. */
export function learnedCounts(model: BayesModel): { total: number; byCategory: Map<string, number> } {
  const byCategory = new Map<string, number>();
  let total = 0;
  for (const [cat, n] of Object.entries(model.docs)) {
    if (n <= 0) continue;
    byCategory.set(cat, n);
    total += n;
  }
  return { total, byCategory };
}

export type RuleCheck = { ok: true; pattern: string } | { ok: false; error: string };

/** A user rule is a word or phrase matched inside the merchant, UPI id or note. */
export function validateRulePattern(raw: string, existing: readonly string[]): RuleCheck {
  const pattern = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (pattern.length < 3) return { ok: false, error: 'Use at least 3 letters so it does not match everything.' };
  if (pattern.length > 40) return { ok: false, error: 'Keep it under 40 letters.' };
  if (existing.includes(pattern)) return { ok: false, error: 'That rule is already there.' };
  return { ok: true, pattern };
}

export const CATEGORY_COLORS = [
  '#E8590C',
  '#2B8A3E',
  '#1971C2',
  '#9C36B5',
  '#C2255C',
  '#0C8599',
  '#E67700',
  '#5F3DC4',
  '#495057',
];

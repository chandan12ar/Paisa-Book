/**
 * Categorisation pipeline (CLAUDE.md §9): user rules → merchant memory → system rules → Bayes → Other.
 * Returns the category, a 0–100 confidence and a short reason the UI can show ("Rule: swiggy").
 */
import { OTHER_CATEGORY_ID } from './defaults';
import { predict, type BayesModel } from './bayes';

export interface Rule {
  pattern: string;
  field: 'merchant' | 'vpa' | 'note' | 'any';
  categoryId: string;
  priority: number;
  createdBy: 'system' | 'user';
}

export interface CategoriseInput {
  merchant: string | null; // display name or raw text
  vpa: string | null;
  note: string | null;
  amount: number;
  date?: string;
  time?: string | null;
  isPerson?: boolean | null;
}

export interface CategoriseContext {
  rules: Rule[];
  /** defaultCategoryId stored on the merchant after a user correction. */
  merchantDefault?: string | null;
  bayes?: BayesModel | null;
  peopleCategoryId?: string;
}

export interface CategoryGuess {
  categoryId: string;
  confidence: number;
  reason: string;
}

export const AUTO_CONFIDENCE = 80;

function fieldText(input: CategoriseInput, field: Rule['field']): string {
  const m = input.merchant ?? '';
  const v = input.vpa ?? '';
  const n = input.note ?? '';
  const t = field === 'merchant' ? m : field === 'vpa' ? v : field === 'note' ? n : `${m} ${v} ${n}`;
  return ` ${t.toLowerCase()} `;
}

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Pattern must start at a word; short patterns (≤ 3 letters, like "vi" or "ola") must be whole words. */
export function ruleMatches(pattern: string, text: string): boolean {
  const p = pattern.trim().toLowerCase();
  if (!p) return false;
  const tail = p.length <= 3 ? '(?![a-z0-9])' : '';
  return new RegExp(`(?:^|[^a-z0-9])${escape(p)}${tail}`).test(text);
}

function matchRule(rules: Rule[], input: CategoriseInput): Rule | null {
  const sorted = [...rules].sort((a, b) => b.priority - a.priority || b.pattern.length - a.pattern.length);
  return sorted.find((r) => ruleMatches(r.pattern, fieldText(input, r.field))) ?? null;
}

export function categorise(input: CategoriseInput, ctx: CategoriseContext): CategoryGuess {
  const user = matchRule(
    ctx.rules.filter((r) => r.createdBy === 'user'),
    input,
  );
  if (user) return { categoryId: user.categoryId, confidence: 100, reason: `Your rule: ${user.pattern}` };
  if (ctx.merchantDefault)
    return { categoryId: ctx.merchantDefault, confidence: 98, reason: 'You set this for the merchant' };
  const sys = matchRule(
    ctx.rules.filter((r) => r.createdBy === 'system'),
    input,
  );
  if (sys) return { categoryId: sys.categoryId, confidence: 85, reason: `Matched "${sys.pattern.trim()}"` };
  if (ctx.bayes) {
    const p = predict(ctx.bayes, input);
    if (p && p.confidence >= 40)
      return { categoryId: p.categoryId, confidence: p.confidence, reason: 'Learned from your history' };
  }
  if (input.isPerson && ctx.peopleCategoryId)
    return { categoryId: ctx.peopleCategoryId, confidence: 60, reason: 'Looks like a person' };
  return { categoryId: OTHER_CATEGORY_ID, confidence: 0, reason: 'No match yet' };
}

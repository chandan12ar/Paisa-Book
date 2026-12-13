/**
 * The category buttons on the Quick tag sheet: recently used first, then the usual order. Categories that
 * differ only by who they are for (Food – Self / Family / Friends) show as one "Food" button; the
 * Self / Family / Friends row then decides which of them is saved.
 */
import { alignCategoryFor, baseLabel, categoryBase, forWhomFromCategoryName, type ForWhom } from './for-whom';

export interface ChoiceCategory {
  id: string;
  name: string;
  emoji: string;
  hidden?: boolean;
}

export interface QuickChoice {
  key: string;
  label: string;
  emoji: string;
  categoryIds: string[];
}

/** Every choice, recently used first. `recent` is category ids, most recent first (duplicates fine). */
export function quickTagChoices(cats: readonly ChoiceCategory[], recent: readonly string[]): QuickChoice[] {
  const byBase = new Map<string, QuickChoice>();
  for (const c of cats) {
    if (c.hidden) continue;
    const key = categoryBase(c.name);
    const existing = byBase.get(key);
    if (existing) {
      existing.categoryIds.push(c.id);
      // The "Self" variant (or the first one) gives the button its emoji.
      if (forWhomFromCategoryName(c.name) === 'self') existing.emoji = c.emoji;
    } else {
      byBase.set(key, { key, label: baseLabel(c.name), emoji: c.emoji, categoryIds: [c.id] });
    }
  }
  const all = [...byBase.values()];
  const out: QuickChoice[] = [];
  for (const id of recent) {
    const ch = all.find((x) => x.categoryIds.includes(id));
    if (ch && !out.includes(ch)) out.push(ch);
  }
  for (const ch of all) if (!out.includes(ch)) out.push(ch);
  return out;
}

export function choiceForCategory(choices: readonly QuickChoice[], categoryId: string | null): QuickChoice | null {
  if (!categoryId) return null;
  return choices.find((c) => c.categoryIds.includes(categoryId)) ?? null;
}

/** The category to save for a button and a "for whom" (Food + Family → Food – Family). */
export function categoryForChoice(
  choice: QuickChoice,
  forWhom: ForWhom | null,
  cats: readonly ChoiceCategory[],
  current: string | null = null,
): string {
  const first = current && choice.categoryIds.includes(current) ? current : choice.categoryIds[0]!;
  if (choice.categoryIds.length === 1) return first;
  const self = choice.categoryIds.find((id) => {
    const c = cats.find((x) => x.id === id);
    return c && forWhomFromCategoryName(c.name) === 'self';
  });
  const start = current && choice.categoryIds.includes(current) ? current : (self ?? first);
  return alignCategoryFor(start, forWhom, cats).categoryId ?? start;
}

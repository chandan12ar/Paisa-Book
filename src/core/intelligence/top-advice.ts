/**
 * The Overview's "What to do" cards: the plan's advice (this month only) and any Spotted findings that are
 * not already on screen, without saying the same thing twice, most pressing first.
 */
import type { Advice } from './advice';
import type { Finding } from './detectors';

export type TopAction = 'entries' | 'people' | 'bills' | 'plan' | 'none';

export interface TopAdvice {
  id: string;
  tone: 'warn' | 'tip' | 'good';
  /** Never holds an amount. */
  title: string;
  /** Why, with the numbers. */
  body: string;
  /** The number the card leads with, if there is one. */
  amount: number | null;
  /** What `amount` means, e.g. "could save a month". */
  amountLabel?: string;
  categoryId?: string;
  action: TopAction;
  weight: number;
}

const PLAN_ACTION: Record<string, TopAction> = {
  short: 'plan',
  repay_urgent: 'plan',
  repay_none: 'plan',
  budget_over: 'plan',
  budget_pace: 'plan',
  emi_share: 'plan',
  savings_goal: 'plan',
  need_money: 'plan',
  subs: 'bills',
  lent_overdue: 'people',
};

/** Plan advice that a Spotted card already covers. */
function coveredBy(a: Advice, shown: readonly Finding[]): boolean {
  const cat = a.id.startsWith('cat_') ? a.id.slice(4) : null;
  if (cat && shown.some((f) => f.categoryId === cat)) return true;
  if (a.id === 'subs') return shown.some((f) => f.id === 'subs_tracked');
  if (a.id === 'lent_overdue') return shown.some((f) => f.id === 'lent_open');
  if (a.id === 'small_food') return shown.some((f) => f.id === 'food_delivery' || f.id === 'small_spends');
  if (a.id === 'budget_over') return shown.some((f) => f.id === 'over_income');
  return false;
}

export function fromPlanAdvice(a: Advice): TopAdvice {
  const categoryId = a.id.startsWith('cat_') ? a.id.slice(4) : undefined;
  return {
    id: a.id,
    tone: a.tone,
    title: a.title,
    body: a.body,
    amount: a.saving,
    amountLabel: a.saving != null ? 'could save a month' : undefined,
    categoryId,
    action: categoryId ? 'entries' : (PLAN_ACTION[a.id] ?? 'none'),
    weight: a.weight,
  };
}

export function fromFinding(f: Finding): TopAdvice {
  return {
    id: f.id,
    tone: f.severity === 'info' ? 'tip' : 'warn',
    title: f.title,
    body: f.detail,
    amount: f.amount > 0 ? f.amount : null,
    categoryId: f.categoryId,
    action: f.action === 'entries' && !f.categoryId ? 'none' : f.action,
    weight: f.amount,
  };
}

const RANK = { warn: 0, tip: 1, good: 2 } as const;

/**
 * Up to `n` cards: plan advice not covered by a shown finding, then findings not shown, warnings first and
 * the biggest money first within a tone.
 */
export function topAdvice(
  planAdvice: readonly Advice[] | null,
  findings: readonly Finding[],
  shown: readonly Finding[],
  n = 3,
): TopAdvice[] {
  const shownIds = new Set(shown.map((f) => f.id));
  const items = [
    ...(planAdvice ?? []).filter((a) => !coveredBy(a, shown)).map(fromPlanAdvice),
    ...findings.filter((f) => !shownIds.has(f.id)).map(fromFinding),
  ];
  const seen = new Set<string>();
  return items
    .sort((a, b) => RANK[a.tone] - RANK[b.tone] || b.weight - a.weight)
    .filter((x) => (seen.has(x.id) ? false : (seen.add(x.id), true)))
    .slice(0, n);
}

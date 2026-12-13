/**
 * Multinomial naive Bayes categoriser (CLAUDE.md §9 step 4). Pure TypeScript, JSON-serialisable model,
 * incremental training. Confidence = posterior × 100, capped at 90.
 */
import { istParts, istMidnight } from '../dates';

export interface BayesModel {
  v: 1;
  docs: Record<string, number>; // category → number of training examples
  tokens: Record<string, Record<string, number>>; // category → token → count
  totals: Record<string, number>; // category → total tokens
  vocab: Record<string, true>;
}

export interface BayesInput {
  merchant: string | null;
  vpa: string | null;
  note: string | null;
  amount: number;
  date?: string;
  time?: string | null;
}

export function emptyModel(): BayesModel {
  return { v: 1, docs: {}, tokens: {}, totals: {}, vocab: {} };
}

function amountBucket(paise: number): string {
  const r = paise / 100;
  if (r < 100) return 'amt:<100';
  if (r < 500) return 'amt:100-500';
  if (r < 2000) return 'amt:500-2k';
  if (r < 10000) return 'amt:2k-10k';
  return 'amt:>10k';
}

export function tokenize(input: BayesInput): string[] {
  const words = (s: string | null) =>
    (s ?? '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((w) => w.length >= 2);
  const vpaLocal = input.vpa
    ? input.vpa
        .split('@')[0]!
        .replace(/\d+/g, ' ')
        .split(/[.\-_\s]+/)
        .filter((w) => w.length >= 2)
    : [];
  const out = [
    ...words(input.merchant),
    ...vpaLocal.map((w) => w.toLowerCase()),
    ...words(input.note).map((w) => `n:${w}`),
    amountBucket(input.amount),
  ];
  if (input.date) {
    const d = istMidnight(input.date);
    out.push(`dow:${istParts(new Date(d.getTime() + 12 * 3_600_000)).dow}`);
  }
  if (input.time) {
    const h = Number(input.time.slice(0, 2));
    out.push(`hr:${h < 6 ? 'night' : h < 11 ? 'morning' : h < 16 ? 'midday' : h < 21 ? 'evening' : 'late'}`);
  }
  return out;
}

export function train(model: BayesModel, input: BayesInput, categoryId: string, weight = 1): BayesModel {
  const toks = tokenize(input);
  model.docs[categoryId] = (model.docs[categoryId] ?? 0) + weight;
  const bag = (model.tokens[categoryId] ??= {});
  for (const t of toks) {
    bag[t] = (bag[t] ?? 0) + weight;
    model.totals[categoryId] = (model.totals[categoryId] ?? 0) + weight;
    model.vocab[t] = true;
  }
  return model;
}

/** Undo a training example (used when the user corrects a category). */
export function untrain(model: BayesModel, input: BayesInput, categoryId: string): BayesModel {
  if (!model.docs[categoryId]) return model;
  return train(model, input, categoryId, -1);
}

export function predict(model: BayesModel, input: BayesInput): { categoryId: string; confidence: number } | null {
  const cats = Object.keys(model.docs).filter((c) => (model.docs[c] ?? 0) > 0);
  if (cats.length === 0) return null;
  const totalDocs = cats.reduce((s, c) => s + model.docs[c]!, 0);
  const V = Math.max(1, Object.keys(model.vocab).length);
  const toks = tokenize(input);
  const logs = cats.map((c) => {
    let lp = Math.log(model.docs[c]! / totalDocs);
    const bag = model.tokens[c] ?? {};
    const tot = model.totals[c] ?? 0;
    for (const t of toks) lp += Math.log(((bag[t] ?? 0) + 1) / (tot + V));
    return lp;
  });
  const max = Math.max(...logs);
  const exps = logs.map((l) => Math.exp(l - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  let best = 0;
  for (let i = 1; i < cats.length; i++) if (exps[i]! > exps[best]!) best = i;
  const posterior = exps[best]! / sum;
  return { categoryId: cats[best]!, confidence: Math.min(90, Math.round(posterior * 100)) };
}

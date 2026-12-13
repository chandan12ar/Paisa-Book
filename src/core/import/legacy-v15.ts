/**
 * Legacy v15 import (CLAUDE.md §15). Pure: turns the old app's JSON backup into an import plan.
 * Tolerant of missing fields; anything it can't read is counted in `skipped`, never thrown.
 */
import { DEFAULT_CATEGORIES, type CategorySeed } from '../categorise/defaults';
import { isValidISODate, toISODate, type ISODate } from '../dates';
import { rupeesToPaise } from '../money';

type PayMethod = 'upi' | 'card' | 'cash' | 'netbanking' | 'other';

export interface PlanCategory {
  key: string; // name, lowercased
  name: string;
  emoji: string;
  existingId: string | null;
  monthlyLimit: number | null;
}

export interface PlanTxn {
  legacyId: string;
  date: ISODate;
  amount: number;
  direction: 'debit' | 'credit';
  kind: 'expense' | 'income';
  categoryKey: string | null;
  payMethod: PayMethod;
  cash: boolean;
  note: string | null;
  tags: string[];
  splitGroupId: string | null;
  incomeSource: string | null;
}

export interface PlanObligation {
  legacyId: string;
  type: 'subscription' | 'bill' | 'rent';
  name: string;
  amount: number;
  dueDay: number;
  categoryKey: string | null;
}

export interface PlanIncomeSource {
  name: string;
  amount: number | null;
  expectedDay: number | null;
}

export interface PlanLend {
  legacyId: string;
  person: string;
  direction: 'out' | 'in';
  amount: number;
  date: ISODate;
  dueDate: ISODate | null;
  note: string | null;
  payments: { amount: number; date: ISODate }[];
}

export interface PlanGoal {
  legacyId: string;
  name: string;
  target: number;
  dueDate: ISODate | null;
  payments: { amount: number; date: ISODate }[];
}

export interface ImportPlan {
  version: number;
  categories: PlanCategory[];
  txns: PlanTxn[];
  budgets: { month: string; amount: number; rollover: boolean }[];
  obligations: PlanObligation[];
  incomeSources: PlanIncomeSource[];
  lends: PlanLend[];
  goals: PlanGoal[];
  skipped: number;
  stats: {
    txns: number;
    incomes: number;
    from: ISODate | null;
    to: ISODate | null;
    spendByYear: Record<string, number>;
    incomeByYear: Record<string, number>;
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null;
const num = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(/[,₹\s]/g, '')) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** v15 stored dates as 'YYYY-MM-DD' or full ISO timestamps; both become IST dates. */
export function legacyDate(v: unknown): ISODate | null {
  const s = str(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isValidISODate(s) ? s : null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : toISODate(d);
}

export function legacyPayMethod(pay: unknown): PayMethod {
  const p = (str(pay) ?? '').toLowerCase();
  if (/phonepe|gpay|google ?pay|paytm|upi|bhim|cred/.test(p)) return 'upi';
  if (/card|credit|debit/.test(p)) return 'card';
  if (/cash/.test(p)) return 'cash';
  if (/net ?bank|neft|imps|bank/.test(p)) return 'netbanking';
  return 'other';
}

/**
 * Built-in categories by lower-case name: current names first, then earlier default names (v15's
 * "Utilities (Bills)" is today's Utilities; "Fuel" now lives in Vehicle). Folded-away categories are skipped.
 */
const builtInByName = (() => {
  const m = new Map<string, CategorySeed>();
  const live = DEFAULT_CATEGORIES.filter((c) => !c.hidden);
  for (const c of live) m.set(c.name.toLowerCase(), c);
  for (const c of live) for (const l of c.legacyNames ?? []) if (!m.has(l.toLowerCase())) m.set(l.toLowerCase(), c);
  return m;
})();

export function planLegacyImport(input: unknown): ImportPlan {
  const root: Obj = Array.isArray(input) ? { v: 1, txs: input } : isObj(input) ? input : {};
  const plan: ImportPlan = {
    version: num(root.v) ?? 0,
    categories: [],
    txns: [],
    budgets: [],
    obligations: [],
    incomeSources: [],
    lends: [],
    goals: [],
    skipped: 0,
    stats: { txns: 0, incomes: 0, from: null, to: null, spendByYear: {}, incomeByYear: {} },
  };

  // Category renames: original name → { n: new name, i: icon }.
  const edits = isObj(root.catEdits) ? root.catEdits : {};
  const cats = new Map<string, PlanCategory>();
  const category = (rawName: unknown): string | null => {
    const original = str(rawName);
    if (!original) return null;
    const edit = edits[original];
    const name = (isObj(edit) ? str(edit.n) : null) ?? original;
    const key = name.toLowerCase();
    if (!cats.has(key)) {
      const builtIn = builtInByName.get(key) ?? builtInByName.get(original.toLowerCase());
      cats.set(key, {
        key,
        name,
        emoji: (isObj(edit) ? str(edit.i) : null) ?? builtIn?.emoji ?? '🏷️',
        existingId: builtIn && builtInByName.get(key) === builtIn ? builtIn.id : null,
        monthlyLimit: null,
      });
    }
    return key;
  };

  for (const c of Array.isArray(root.cats) ? root.cats : []) {
    if (typeof c === 'string') category(c);
    else if (isObj(c)) {
      const key = category(c.n ?? c.name);
      const emoji = str(c.i ?? c.emoji);
      if (key && emoji && !cats.get(key)!.existingId) cats.get(key)!.emoji = emoji;
    }
  }

  const addYear = (bucket: Record<string, number>, date: ISODate, amount: number) => {
    const y = date.slice(0, 4);
    bucket[y] = (bucket[y] ?? 0) + amount;
  };
  const span = (date: ISODate) => {
    if (!plan.stats.from || date < plan.stats.from) plan.stats.from = date;
    if (!plan.stats.to || date > plan.stats.to) plan.stats.to = date;
  };

  for (const raw of Array.isArray(root.txs) ? root.txs : []) {
    if (!isObj(raw)) {
      plan.skipped++;
      continue;
    }
    const amt = num(raw.amt);
    const date = legacyDate(raw.date);
    const id = str(raw.id);
    if (amt == null || amt <= 0 || !date || !id) {
      plan.skipped++;
      continue;
    }
    const pay = legacyPayMethod(raw.pay);
    const amount = rupeesToPaise(amt);
    plan.txns.push({
      legacyId: `v15:tx:${id}`,
      date,
      amount,
      direction: 'debit',
      kind: 'expense',
      categoryKey: category(raw.cat),
      payMethod: pay,
      cash: pay === 'cash',
      note: str(raw.note),
      tags: raw.rid != null ? ['recurring'] : [],
      splitGroupId: str(raw.sid) ? `v15:split:${str(raw.sid)}` : null,
      incomeSource: null,
    });
    plan.stats.txns++;
    addYear(plan.stats.spendByYear, date, amount);
    span(date);
  }

  for (const raw of Array.isArray(root.incomes) ? root.incomes : []) {
    const amt = isObj(raw) ? num(raw.amt) : null;
    const date = isObj(raw) ? legacyDate(raw.date) : null;
    const id = isObj(raw) ? str(raw.id) : null;
    if (!isObj(raw) || amt == null || amt <= 0 || !date || !id) {
      plan.skipped++;
      continue;
    }
    const amount = rupeesToPaise(amt);
    plan.txns.push({
      legacyId: `v15:in:${id}`,
      date,
      amount,
      direction: 'credit',
      kind: 'income',
      categoryKey: null,
      payMethod: 'other',
      cash: false,
      note: str(raw.src),
      tags: [],
      splitGroupId: null,
      incomeSource: str(raw.src),
    });
    plan.stats.incomes++;
    addYear(plan.stats.incomeByYear, date, amount);
    span(date);
  }

  if (isObj(root.limits)) {
    for (const [name, v] of Object.entries(root.limits)) {
      const key = category(name);
      const n = num(v);
      if (key && n != null && n > 0) cats.get(key)!.monthlyLimit = rupeesToPaise(n);
    }
  }

  if (isObj(root.budgets)) {
    const b = root.budgets;
    const rollover = b.rollover === true;
    const def = num(b.def);
    if (def != null && def > 0) plan.budgets.push({ month: 'default', amount: rupeesToPaise(def), rollover });
    if (isObj(b.m)) {
      for (const [month, v] of Object.entries(b.m)) {
        const n = num(v);
        if (/^\d{4}-\d{2}$/.test(month) && n != null && n >= 0)
          plan.budgets.push({ month, amount: rupeesToPaise(n), rollover });
      }
    }
  }

  (Array.isArray(root.recur) ? root.recur : []).forEach((raw, i) => {
    if (!isObj(raw)) return void plan.skipped++;
    const amt = num(raw.amt);
    const name = str(raw.name ?? raw.note ?? raw.src ?? raw.cat) ?? 'Recurring';
    const day = Math.min(31, Math.max(1, Math.round(num(raw.day) ?? num(raw.dom) ?? 1)));
    if (str(raw.kind) === 'income') {
      plan.incomeSources.push({ name, amount: amt != null ? rupeesToPaise(amt) : null, expectedDay: day });
      return;
    }
    if (amt == null || amt <= 0) return void plan.skipped++;
    const catKey = category(raw.cat);
    const catName = (catKey ?? '').toLowerCase();
    plan.obligations.push({
      legacyId: `v15:recur:${str(raw.id) ?? i}`,
      type: /rent/.test(catName) ? 'rent' : /bill|utilit|recharge/.test(catName) ? 'bill' : 'subscription',
      name,
      amount: rupeesToPaise(amt),
      dueDay: day,
      categoryKey: catKey,
    });
  });

  const payments = (list: unknown): { amount: number; date: ISODate }[] =>
    (Array.isArray(list) ? list : []).flatMap((p) => {
      if (!isObj(p)) return [];
      const a = num(p.amt);
      const d = legacyDate(p.date);
      return a != null && a > 0 && d ? [{ amount: rupeesToPaise(a), date: d }] : [];
    });

  (Array.isArray(root.lends) ? root.lends : []).forEach((raw, i) => {
    const amt = isObj(raw) ? num(raw.amt) : null;
    const date = isObj(raw) ? legacyDate(raw.date) : null;
    const person = isObj(raw) ? str(raw.name) : null;
    if (!isObj(raw) || amt == null || amt <= 0 || !date || !person) return void plan.skipped++;
    plan.lends.push({
      legacyId: `v15:lend:${str(raw.id) ?? i}`,
      person,
      direction: str(raw.dir) === 'in' ? 'in' : 'out',
      amount: rupeesToPaise(amt),
      date,
      dueDate: legacyDate(raw.due),
      note: str(raw.note),
      payments: payments(raw.repaid),
    });
  });

  (Array.isArray(root.goals) ? root.goals : []).forEach((raw, i) => {
    const target = isObj(raw) ? num(raw.target) : null;
    const name = isObj(raw) ? str(raw.name) : null;
    if (!isObj(raw) || target == null || target <= 0 || !name) return void plan.skipped++;
    plan.goals.push({
      legacyId: `v15:goal:${str(raw.id) ?? i}`,
      name,
      target: rupeesToPaise(target),
      dueDate: legacyDate(raw.due),
      payments: payments(raw.saved),
    });
  });

  plan.categories = [...cats.values()];
  return plan;
}

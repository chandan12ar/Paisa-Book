/** Loads everything the Intelligence plan needs from the ledger and hands it to the pure engine. */
import { isNull, min } from 'drizzle-orm';

import { baseBudget } from '../../core/budget/wallet';
import { endOfMonth } from '../../core/budget/safe-to-spend';
import type { ISODate } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { buildPlan, type MonthPlan } from '../../core/intelligence/plan';
import type { Debt, RepayStrategy } from '../../core/intelligence/repay';
import { safeLog } from '../../security/privacy';
import { listCategories } from '../repos/categories';
import { listBudgets, listGoals, listIncomeSources, listLends } from '../repos/money';
import { listInstalments, listObligations } from '../repos/obligations';
import { getJson, getSetting, setJson, SETTING_KEYS } from '../repos/settings';
import { countsAsSpend, listTxns } from '../repos/transactions';
import { transactions } from '../schema';
import type { RepoCtx } from '../types';

/** A saved value that is there but can't be used (unreadable JSON or the wrong shape): logged, then ignored. */
async function readSetting<T>(ctx: RepoCtx, key: string, fallback: T, ok: (v: unknown) => boolean): Promise<T> {
  const raw = await getSetting(ctx.db, key);
  if (raw == null) return fallback;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch (e) {
    safeLog(`plan setting ${key} is unreadable, using the default`, String(e));
    return fallback;
  }
  if (!ok(v)) {
    safeLog(`plan setting ${key} has an unexpected value, using the default`);
    return fallback;
  }
  return v as T;
}

export async function getPlanMoney(ctx: RepoCtx): Promise<number | null> {
  // null is what "cleared" saves; anything else must be a positive whole number of paise.
  return readSetting<number | null>(
    ctx,
    SETTING_KEYS.planMoney,
    null,
    (v) => v === null || (typeof v === 'number' && Number.isInteger(v) && v > 0),
  );
}

export async function setPlanMoney(ctx: RepoCtx, paise: number | null): Promise<void> {
  await setJson(ctx.db, SETTING_KEYS.planMoney, paise != null && paise > 0 ? paise : null);
}

export async function getRepayStrategy(ctx: RepoCtx): Promise<RepayStrategy> {
  return readSetting<RepayStrategy>(ctx, SETTING_KEYS.repayStrategy, 'share', (v) => v === 'share' || v === 'smallest');
}

/** First day anything was tracked (earliest entry still in the ledger), or null for an empty ledger. */
async function trackingSince(ctx: RepoCtx): Promise<ISODate | null> {
  const r = await ctx.db
    .select({ d: min(transactions.date) })
    .from(transactions)
    .where(isNull(transactions.deletedAt))
    .get();
  return r?.d ?? null;
}

export async function setRepayStrategy(ctx: RepoCtx, s: RepayStrategy): Promise<void> {
  await setJson(ctx.db, SETTING_KEYS.repayStrategy, s);
}

export async function loadPlan(ctx: RepoCtx, today: ISODate): Promise<MonthPlan> {
  const month = today.slice(0, 7);
  const [txns, obligations, insts, lends, cats, sources, budgets, goals, savingsGoal, moneyOverride, strategy, since] =
    await Promise.all([
      listTxns(ctx, { from: `${addMonths(month, -3)}-01`, to: today }),
      listObligations(ctx),
      listInstalments(ctx, { from: `${month}-01`, to: endOfMonth(today) }),
      listLends(ctx),
      listCategories(ctx.db, { includeHidden: true }),
      listIncomeSources(ctx),
      listBudgets(ctx),
      listGoals(ctx),
      getJson<number>(ctx.db, SETTING_KEYS.monthlySavingsGoal, 0),
      getPlanMoney(ctx),
      getRepayStrategy(ctx),
      trackingSince(ctx),
    ]);
  const active = new Map(obligations.filter((o) => o.active).map((o) => [o.id, o]));
  const toDebt = (l: (typeof lends)[number]): Debt => ({
    id: l.id,
    person: l.person,
    remaining: Math.max(0, l.amount - l.repaid),
    dueDate: l.dueDate,
    date: l.date,
  });
  const open = lends.filter((l) => !l.settledAt);
  const expected = sources.reduce((s, x) => s + (x.amount ?? 0), 0);
  const saved = goals
    .flatMap((g) => g.payments)
    .filter((p) => p.date.startsWith(month))
    .reduce((s, p) => s + p.amount, 0);

  return buildPlan({
    today,
    txns: txns.map((t) => ({
      id: t.id,
      date: t.date,
      amount: t.amount,
      direction: t.direction,
      kind: t.kind,
      categoryId: t.categoryId,
      merchantId: t.merchantId,
      merchantName: t.merchantName,
      isPerson: t.isPerson,
      spend: countsAsSpend(t),
      linked: t.emiInstalmentId != null,
      forWhom: t.forWhom,
      refundOf: t.kind === 'refund' ? t.linkedTxnId : null,
    })),
    dues: insts
      .filter((i) => active.has(i.obligationId) && i.status !== 'skipped')
      .map((i) => {
        const o = active.get(i.obligationId)!;
        return {
          obligationId: o.id,
          name: o.name,
          type: o.type,
          dueDate: i.dueDate,
          amount: i.amount ?? o.amount,
          paid: i.status === 'paid' || i.status === 'double_debited',
          // Paid with a matched debit: counted as a commitment. Paid by hand (no matched debit): left out of
          // the commitment totals, because the debit that paid it is already in everyday spending.
          hasPaidTxn: i.paidTxnIds.length > 0,
        };
      }),
    borrowed: open.filter((l) => l.direction === 'in').map(toDebt),
    lent: open.filter((l) => l.direction === 'out').map(toDebt),
    categories: cats.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      group: c.group,
      monthlyLimit: c.monthlyLimit,
    })),
    moneyOverride,
    incomeExpected: expected > 0 ? expected : null,
    budget: baseBudget(
      budgets.map((b) => ({ month: b.month, amount: b.amount, rollover: b.rollover })),
      month,
    ),
    savingsGoalLeft: Math.max(0, savingsGoal - saved),
    strategy,
    trackingSince: since,
  });
}

/** Home's money cards: safe to spend, the budget wallet, the next 7 days and the backup nudge. */
import { safeToSpend, endOfMonth, type SafeToSpend } from '../../core/budget/safe-to-spend';
import { wallet, type Wallet } from '../../core/budget/wallet';
import { addDays, type ISODate } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { nextSalaryDate } from '../../core/emi/shortfall';
import { listAccounts } from '../repos/accounts';
import { listCategories } from '../repos/categories';
import { listBudgets, listGoals, listIncomeSources } from '../repos/money';
import { listInstalments, listObligations } from '../repos/obligations';
import { getJson, getSetting, SETTING_KEYS } from '../repos/settings';
import { countsAsSpend, listTxns } from '../repos/transactions';
import type { RepoCtx } from '../types';

const OPEN = ['upcoming', 'due', 'missed'] as const;
export const BACKUP_EVERY_DAYS = 7;

export interface HomeMoney {
  sts: SafeToSpend;
  wallet: Wallet;
  next7: { id: string; obligationId: string; name: string; dueDate: ISODate; amount: number | null }[];
  backupDue: boolean;
  savingsGoal: number;
  limits: { categoryId: string; name: string; spent: number; limit: number }[];
  setup: { balance: boolean; payday: boolean; entries: boolean; hidden: boolean };
}

export function backupIsDue(lastBackupAt: string | null, txnCount: number, now: Date): boolean {
  if (txnCount < 20) return false;
  if (!lastBackupAt) return true;
  return now.getTime() - new Date(lastBackupAt).getTime() > BACKUP_EVERY_DAYS * 86_400_000;
}

export async function homeMoney(ctx: RepoCtx, today: ISODate, now = new Date()): Promise<HomeMoney> {
  const month = today.slice(0, 7);
  const [accounts, sources, budgets, goals, obligations, savingsGoal, lastBackupAt] = await Promise.all([
    listAccounts(ctx),
    listIncomeSources(ctx),
    listBudgets(ctx),
    listGoals(ctx),
    listObligations(ctx),
    getJson<number>(ctx.db, SETTING_KEYS.monthlySavingsGoal, 0),
    getJson<string | null>(ctx.db, SETTING_KEYS.lastBackupAt, null),
  ]);
  const setupHidden = await getJson<boolean>(ctx.db, SETTING_KEYS.onboardingDone, false);
  const nextSalary = nextSalaryDate(
    sources.map((s) => ({ expectedDay: s.expectedDay })),
    today,
  );
  const until = nextSalary ?? endOfMonth(today);
  const insts = await listInstalments(ctx, {
    from: today,
    to: until > addDays(today, 7) ? until : addDays(today, 7),
    statuses: [...OPEN],
  });
  const active = new Map(obligations.filter((o) => o.active).map((o) => [o.id, o]));
  const openInsts = insts.filter((i) => active.has(i.obligationId));

  const savedThisMonth = goals
    .flatMap((g) => g.payments)
    .filter((p) => p.date.startsWith(month))
    .reduce((s, p) => s + p.amount, 0);
  const sts = safeToSpend({
    today,
    accounts,
    dues: openInsts.map((i) => ({ dueDate: i.dueDate, amount: i.amount, open: true })),
    nextSalary,
    savingsGoalLeft: Math.max(0, savingsGoal - savedThisMonth),
  });

  const txns = await listTxns(ctx, { from: `${addMonths(month, -24)}-01`, to: today });
  const spentByMonth = new Map<string, number>();
  for (const t of txns) {
    if (!countsAsSpend(t)) continue;
    const m = t.date.slice(0, 7);
    spentByMonth.set(m, (spentByMonth.get(m) ?? 0) + t.amount);
  }

  const cats = await listCategories(ctx.db);
  const spentByCat = new Map<string, number>();
  for (const t of txns)
    if (countsAsSpend(t) && t.date.startsWith(month) && t.categoryId)
      spentByCat.set(t.categoryId, (spentByCat.get(t.categoryId) ?? 0) + t.amount);
  const limitWarnPct = await getJson<number>(ctx.db, 'limit_warn_pct', 100);
  const limits = cats
    .filter((c) => c.monthlyLimit != null && c.monthlyLimit > 0)
    .map((c) => ({
      categoryId: c.id,
      name: `${c.emoji} ${c.name}`,
      spent: spentByCat.get(c.id) ?? 0,
      limit: c.monthlyLimit!,
    }))
    .filter((l) => l.spent * 100 >= l.limit * limitWarnPct);

  const next7 = openInsts
    .filter((i) => i.dueDate <= addDays(today, 7))
    .map((i) => ({
      id: i.id,
      obligationId: i.obligationId,
      name: active.get(i.obligationId)!.name,
      dueDate: i.dueDate,
      amount: i.amount,
    }));

  return {
    sts,
    wallet: wallet(
      budgets.map((b) => ({ month: b.month, amount: b.amount, rollover: b.rollover })),
      spentByMonth,
      month,
      (await getSetting(ctx.db, SETTING_KEYS.rolloverSince)) || null,
    ),
    next7,
    backupDue: backupIsDue(lastBackupAt, txns.length, now),
    savingsGoal,
    limits,
    setup: {
      balance: accounts.some((a) => a.type !== 'cash' && a.lastBalance != null),
      payday: sources.some((s) => s.expectedDay != null),
      entries: txns.length > 0,
      hidden: setupHidden,
    },
  };
}

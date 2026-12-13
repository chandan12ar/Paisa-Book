/** Home's money cards: safe to spend, the budget wallet, the next 7 days and the backup nudge. */
import { safeToSpend, endOfMonth, type SafeToSpend } from '../../core/budget/safe-to-spend';
import { baseBudget, wallet, type Wallet } from '../../core/budget/wallet';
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

/** One open EMI or bill instalment, with the account it is paid from. */
export interface HomeDue {
  id: string;
  obligationId: string;
  name: string;
  dueDate: ISODate;
  amount: number | null;
  /** 'emi', 'bill', ... as the obligation says. */
  type: string;
  /** The account the obligation is debited from, if set. */
  accountId: string | null;
}

export interface HomeMoney {
  sts: SafeToSpend;
  wallet: Wallet;
  next7: HomeDue[];
  /** Open instalments due from the 1st to the last day of today's month (missed ones included), soonest first. */
  dueThisMonth: HomeDue[];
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

  const toDue = (i: (typeof insts)[number]): HomeDue => {
    const o = active.get(i.obligationId)!;
    return {
      id: i.id,
      obligationId: i.obligationId,
      name: o.name,
      dueDate: i.dueDate,
      amount: i.amount,
      type: o.type,
      accountId: o.debitAccountId ?? null,
    };
  };
  const next7 = openInsts.filter((i) => i.dueDate <= addDays(today, 7)).map(toDue);
  const monthInsts = await listInstalments(ctx, {
    from: `${month}-01`,
    to: endOfMonth(today),
    statuses: [...OPEN],
  });
  const dueThisMonth = monthInsts
    .filter((i) => active.has(i.obligationId))
    .map(toDue)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  return {
    sts,
    wallet: wallet(
      budgets.map((b) => ({ month: b.month, amount: b.amount, rollover: b.rollover })),
      spentByMonth,
      month,
      (await getSetting(ctx.db, SETTING_KEYS.rolloverSince)) || null,
    ),
    next7,
    dueThisMonth,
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

/**
 * The budget wallet for any month (Home's month switcher). Same rules as homeMoney's wallet, which stays the
 * one to use for this month. Without a budget for the month it returns a wallet with no total and skips the
 * spend query.
 */
export async function monthWallet(ctx: RepoCtx, month: string): Promise<Wallet> {
  const budgets = (await listBudgets(ctx)).map((b) => ({ month: b.month, amount: b.amount, rollover: b.rollover }));
  if (baseBudget(budgets, month) == null) return wallet(budgets, new Map(), month);
  const txns = await listTxns(ctx, { from: `${addMonths(month, -24)}-01`, to: endOfMonth(`${month}-01`) });
  const spentByMonth = new Map<string, number>();
  for (const t of txns) {
    if (!countsAsSpend(t)) continue;
    const m = t.date.slice(0, 7);
    spentByMonth.set(m, (spentByMonth.get(m) ?? 0) + t.amount);
  }
  return wallet(budgets, spentByMonth, month, (await getSetting(ctx.db, SETTING_KEYS.rolloverSince)) || null);
}

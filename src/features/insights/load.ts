/**
 * Loads one month of Intelligence (and the 11 months before it, for trends and "usual") from the ledger and
 * hands it to the pure maths in src/core. Screens stay thin: they only draw what comes back.
 */
import { todayIST, type ISODate } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { monthInsights, type MonthInsights } from '../../core/insights/compute';
import type { DetectInput } from '../../core/intelligence/detectors';
import {
  compareMonths,
  investedThisMonth,
  isSavingsCategory,
  leftThisMonth,
  monthFlow,
  payeeStats,
  peopleLedger,
  type CompareRow,
  type Invested,
  type LeftThisMonth,
  type MonthFlow,
  type PayeeRow,
  type PersonRow,
  type ReviewTxn,
} from '../../core/intelligence/review';
import { listCategories } from '../../data/repos/categories';
import { listGoals, listLends } from '../../data/repos/money';
import { listInstalments, listObligations } from '../../data/repos/obligations';
import { countsAsSpend, listTxns } from '../../data/repos/transactions';
import type { RepoCtx } from '../../data/types';

/** How many months the Trends chart shows (the selected month and the 11 before it). */
export const TREND_MONTHS = 12;

export interface CategoryLite {
  id: string;
  name: string;
  color: string | null;
  group: string;
  monthlyLimit: number | null;
}

export interface IntelligenceData {
  month: string;
  today: ISODate;
  isCurrent: boolean;
  /** Any entry at all in the 12 months loaded. */
  anyEver: boolean;
  /** Any entry in the selected month. */
  anyMonth: boolean;
  ins: MonthInsights;
  flow: MonthFlow;
  prevFlow: MonthFlow;
  left: LeftThisMonth;
  invested: Invested;
  compare: CompareRow[];
  /** Input for the Spotted checks; the screen runs them with its own amount formatter (privacy mode). */
  detect: DetectInput;
  people: PersonRow[];
  payees: { rows: PayeeRow[]; mostOften: PayeeRow | null };
  categories: CategoryLite[];
}

export async function loadIntelligence(
  ctx: RepoCtx,
  month: string,
  today: ISODate = todayIST(),
): Promise<IntelligenceData> {
  const from = `${addMonths(month, -(TREND_MONTHS - 1))}-01`;
  const [txns, obligations, insts, lends, goals, cats] = await Promise.all([
    listTxns(ctx, { from, to: `${month}-31` }),
    listObligations(ctx, { includeInactive: true }),
    listInstalments(ctx, { from: `${month}-01`, to: `${month}-31` }),
    listLends(ctx),
    listGoals(ctx),
    listCategories(ctx.db, { includeHidden: true }),
  ]);
  const isCurrent = month === today.slice(0, 7);
  const rows: ReviewTxn[] = txns.map((t) => ({
    id: t.id,
    date: t.date,
    time: t.time,
    amount: t.amount,
    direction: t.direction,
    kind: t.kind,
    categoryId: t.categoryId,
    merchantId: t.merchantId,
    merchantName: t.merchantName,
    isPerson: t.isPerson,
    spend: countsAsSpend(t),
    linked: t.emiInstalmentId != null,
  }));
  const ins = monthInsights(
    txns.map((t, i) => ({ ...rows[i]!, forWhom: t.forWhom })),
    month,
    TREND_MONTHS,
  );

  const byId = new Map(obligations.map((o) => [o.id, o]));
  const dues = insts
    .filter((i) => byId.get(i.obligationId)?.active && i.status !== 'skipped')
    .map((i) => {
      const o = byId.get(i.obligationId)!;
      return {
        type: o.type,
        dueDate: i.dueDate,
        amount: i.amount ?? o.amount,
        paid: i.status === 'paid' || i.status === 'double_debited',
      };
    });
  const sipTxnIds = new Set(insts.filter((i) => byId.get(i.obligationId)?.type === 'sip').flatMap((i) => i.paidTxnIds));

  const flow = monthFlow(rows, month);
  const prevFlow = monthFlow(rows, addMonths(month, -1));
  const open = lends.filter((l) => !l.settledAt);
  const categories: CategoryLite[] = cats.map((c) => ({
    id: c.id,
    name: c.name,
    color: c.color ?? null,
    group: c.group,
    monthlyLimit: c.monthlyLimit ?? null,
  }));

  return {
    month,
    today,
    isCurrent,
    anyEver: txns.length > 0,
    anyMonth: txns.some((t) => t.date.startsWith(month)),
    ins,
    flow,
    prevFlow,
    left: leftThisMonth(flow, dues, isCurrent),
    invested: investedThisMonth(
      {
        month,
        txns: rows,
        savingsCategoryIds: new Set(categories.filter(isSavingsCategory).map((c) => c.id)),
        sipTxnIds,
        goalPayments: goals.flatMap((g) => g.payments),
      },
      flow.income,
    ),
    compare: compareMonths(flow, prevFlow),
    detect: {
      month,
      today,
      txns: rows,
      categories,
      subscriptions: obligations
        .filter((o) => o.active && o.type === 'subscription')
        .map((o) => ({ name: o.name, amount: o.amount })),
      lent: open
        .filter((l) => l.direction === 'out')
        .map((l) => ({
          person: l.person,
          remaining: Math.max(0, l.amount - l.repaid),
          date: l.date,
          dueDate: l.dueDate,
        })),
    },
    people: peopleLedger(
      ins.people,
      open.map((l) => ({ person: l.person, direction: l.direction, remaining: Math.max(0, l.amount - l.repaid) })),
    ),
    payees: payeeStats(ins.topMerchants),
    categories,
  };
}

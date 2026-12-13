/** EMI engine glue: schedule upkeep, status moves, matching new debits, overview for the EMI tab. */
import { addDays, todayIST, type ISODate } from '../../core/dates';
import { detectRecurring, type PriceChange, type Suggestion } from '../../core/emi/detect';
import { matchDebit, type Candidate } from '../../core/emi/match';
import { missingInstalments, timeStatus } from '../../core/emi/schedule';
import { accountNeeds, nextSalaryDate, type AccountNeed, type DueItem } from '../../core/emi/shortfall';
import type { DebitCore } from '../../core/emi/types';
import { EMI_CATEGORY_ID } from '../../core/categorise/defaults';
import { listAccounts } from '../repos/accounts';
import { listIncomeSources } from '../repos/money';
import {
  alertFired,
  getInstalment,
  getObligation,
  insertInstalments,
  listInstalments,
  listObligations,
  logAlert,
  updateInstalment,
  type InstalmentView,
  type ObligationView,
} from '../repos/obligations';
import { getTxn, listTxns, updateTxn, type TxnView } from '../repos/transactions';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';

/** Fills missing instalments for every active obligation and applies time-driven status moves. Idempotent. */
export async function refreshSchedules(
  ctx: RepoCtx,
  today: ISODate = todayIST(),
): Promise<{ created: number; changed: number }> {
  const obls = await listObligations(ctx);
  let created = 0;
  let changed = 0;
  for (const o of obls) {
    const existing = await listInstalments(ctx, { obligationIds: [o.id] });
    const missing = missingInstalments(
      o,
      existing.map((i) => i.dueDate),
      today,
    );
    if (missing.length) created += await insertInstalments(ctx, o.id, missing);
    for (const i of existing) {
      const next = timeStatus(i, o.graceDays, today);
      if (next !== i.status) {
        await updateInstalment(ctx, i.id, { status: next });
        changed++;
      }
    }
  }
  return { created, changed };
}

function debitFrom(t: TxnView): DebitCore {
  return {
    id: t.id,
    date: t.date,
    time: t.time,
    amount: t.amount,
    payMethod: t.payMethod,
    accountId: t.accountId,
    text: [t.merchantName, t.merchantRaw, t.note].filter(Boolean).join(' '),
    reference: t.reference,
  };
}

async function candidatesAround(ctx: RepoCtx, date: ISODate): Promise<Candidate[]> {
  const obls = await listObligations(ctx);
  if (!obls.length) return [];
  const byId = new Map(obls.map((o) => [o.id, o]));
  const insts = await listInstalments(ctx, {
    from: addDays(date, -7),
    to: addDays(date, 5),
    obligationIds: obls.map((o) => o.id),
  });
  return insts.map((i) => ({ obligation: byId.get(i.obligationId)!, instalment: i }));
}

export type LinkOutcome = 'none' | 'paid' | 'double' | 'ambiguous' | 'skipped';

/** Try to match one debit to an instalment. Runs after ingest and after a manual add. */
export async function matchTxnToEmi(ctx: RepoCtx, txnId: string): Promise<LinkOutcome> {
  const t = await getTxn(ctx, txnId);
  if (!t || t.direction !== 'debit' || t.deletedAt || t.emiInstalmentId) return 'skipped';
  if (['transfer', 'card_payment', 'refund', 'lend_out', 'lend_in', 'ignored'].includes(t.kind)) return 'skipped';
  const r = matchDebit(debitFrom(t), await candidatesAround(ctx, t.date));
  if (r.kind === 'none') return 'none';
  if (r.kind === 'ambiguous') {
    await updateTxn(ctx, t.id, { reviewStatus: 'needs_review' });
    return 'ambiguous';
  }
  const inst = r.candidate.instalment;
  const paidTxnIds = [...inst.paidTxnIds, t.id];
  await updateInstalment(ctx, inst.id, {
    status: r.kind === 'paid' ? 'paid' : 'double_debited',
    paidTxnIds,
    resolvedAt: new Date().toISOString(),
  });
  await updateTxn(ctx, t.id, {
    kind: 'emi',
    emiInstalmentId: inst.id,
    categoryId: !t.categoryId || t.categoryId === 'cat_other' ? EMI_CATEGORY_ID : t.categoryId,
    reviewStatus: r.kind === 'double' ? 'needs_review' : t.reviewStatus,
  });
  return r.kind;
}

/** Link a transaction to a chosen instalment by hand (from EMI detail or a review). */
export async function linkTxnToInstalment(ctx: RepoCtx, txnId: string, instalmentId: string): Promise<void> {
  await withTransaction(ctx, async () => {
    const inst = await getInstalment(ctx, instalmentId);
    const t = await getTxn(ctx, txnId);
    if (!inst || !t) throw new Error('Not found');
    if (t.emiInstalmentId && t.emiInstalmentId !== instalmentId) await unlinkTxnInner(ctx, t.id);
    const ids = [...new Set([...inst.paidTxnIds, t.id])];
    await updateInstalment(ctx, inst.id, {
      status: ids.length > 1 ? 'double_debited' : 'paid',
      paidTxnIds: ids,
      resolvedAt: new Date().toISOString(),
    });
    await updateTxn(ctx, t.id, {
      kind: 'emi',
      emiInstalmentId: inst.id,
      categoryId: t.categoryId ?? EMI_CATEGORY_ID,
      reviewStatus: 'confirmed',
    });
  });
}

async function unlinkTxnInner(ctx: RepoCtx, txnId: string): Promise<void> {
  const t = await getTxn(ctx, txnId);
  if (!t?.emiInstalmentId) return;
  const inst = await getInstalment(ctx, t.emiInstalmentId);
  if (inst) {
    const ids = inst.paidTxnIds.filter((x) => x !== txnId);
    const o = await getObligation(ctx, inst.obligationId);
    const status =
      ids.length > 1
        ? 'double_debited'
        : ids.length === 1
          ? 'paid'
          : timeStatus({ dueDate: inst.dueDate, status: 'upcoming' }, o?.graceDays ?? 2, todayIST());
    await updateInstalment(ctx, inst.id, { paidTxnIds: ids, status, resolvedAt: ids.length ? inst.resolvedAt : null });
  }
  await updateTxn(ctx, txnId, { kind: 'expense', emiInstalmentId: null });
}

/** "This isn't the EMI": unlink a transaction and reopen its instalment. */
export async function unlinkTxn(ctx: RepoCtx, txnId: string): Promise<void> {
  await withTransaction(ctx, () => unlinkTxnInner(ctx, txnId));
}

/** Mark a double debit as sorted (refund received or it was intended). */
export async function resolveDouble(ctx: RepoCtx, instalmentId: string, note: string): Promise<void> {
  await updateInstalment(ctx, instalmentId, { status: 'paid', note, resolvedAt: new Date().toISOString() });
}

export async function skipInstalment(ctx: RepoCtx, instalmentId: string): Promise<void> {
  await updateInstalment(ctx, instalmentId, { status: 'skipped', resolvedAt: new Date().toISOString() });
}

/** For a missed instalment: "I paid it another way". */
export async function markPaidManually(ctx: RepoCtx, instalmentId: string): Promise<void> {
  await updateInstalment(ctx, instalmentId, {
    status: 'paid',
    note: 'Marked paid by you',
    resolvedAt: new Date().toISOString(),
  });
}

// ---- overview for the EMI tab ----

export interface ObligationCard {
  obligation: ObligationView;
  next: InstalmentView | null;
  paidCount: number;
  total: number | null;
  problem: InstalmentView | null;
}

export interface EmiOverview {
  today: ISODate;
  month: { paid: number; due: number; total: number; paidCount: number; count: number };
  next: { obligation: ObligationView; instalment: InstalmentView } | null;
  alerts: { obligation: ObligationView; instalment: InstalmentView }[];
  upcoming: { obligation: ObligationView; instalment: InstalmentView }[];
  needs: AccountNeed[];
  salary: ISODate | null;
  cards: ObligationCard[];
}

export async function emiOverview(ctx: RepoCtx, today: ISODate = todayIST()): Promise<EmiOverview> {
  const obls = await listObligations(ctx);
  const byId = new Map(obls.map((o) => [o.id, o]));
  const insts = await listInstalments(ctx, { obligationIds: obls.map((o) => o.id) });
  const month = today.slice(0, 7);
  const withO = insts
    .filter((i) => byId.has(i.obligationId))
    .map((i) => ({ obligation: byId.get(i.obligationId)!, instalment: i }));
  const thisMonth = withO.filter((x) => x.instalment.dueDate.startsWith(month) && x.instalment.status !== 'skipped');
  const amt = (x: { obligation: ObligationView; instalment: InstalmentView }) =>
    x.instalment.amount ?? x.obligation.amount ?? 0;
  const paidNow = thisMonth.filter((x) => x.instalment.status === 'paid' || x.instalment.status === 'double_debited');
  const open = withO.filter(
    (x) => (x.instalment.status === 'upcoming' || x.instalment.status === 'due') && x.instalment.dueDate >= today,
  );
  const alerts = withO.filter(
    (x) => x.instalment.status === 'double_debited' || (x.instalment.status === 'missed' && !x.instalment.resolvedAt),
  );
  const upcoming = open.filter((x) => x.instalment.dueDate <= addDays(today, 30));
  const accounts = await listAccounts(ctx);
  const salary = nextSalaryDate(await listIncomeSources(ctx), today);
  const dueItems: DueItem[] = withO.map((x) => ({
    obligationId: x.obligation.id,
    name: x.obligation.name,
    accountId: x.obligation.debitAccountId,
    dueDate: x.instalment.dueDate,
    amount: amt(x),
    status: x.instalment.status,
  }));
  const cards: ObligationCard[] = obls.map((o) => {
    const mine = withO.filter((x) => x.obligation.id === o.id).map((x) => x.instalment);
    return {
      obligation: o,
      next: mine.find((i) => (i.status === 'upcoming' || i.status === 'due') && i.dueDate >= today) ?? null,
      paidCount: mine.filter((i) => i.status === 'paid' || i.status === 'double_debited').length,
      total: o.totalInstalments,
      problem: mine.find((i) => i.status === 'double_debited' || (i.status === 'missed' && !i.resolvedAt)) ?? null,
    };
  });
  return {
    today,
    month: {
      paid: paidNow.reduce((s, x) => s + amt(x), 0),
      due: thisMonth.filter((x) => !paidNow.includes(x)).reduce((s, x) => s + amt(x), 0),
      total: thisMonth.reduce((s, x) => s + amt(x), 0),
      paidCount: paidNow.length,
      count: thisMonth.length,
    },
    next: open[0] ?? null,
    alerts,
    upcoming,
    needs: accountNeeds(
      dueItems,
      accounts.map((a) => ({ id: a.id, label: a.label, lastBalance: a.lastBalance, lastBalanceAt: a.lastBalanceAt })),
      today,
      salary,
    ),
    salary,
    cards: cards.sort((a, b) => (a.next?.dueDate ?? '9999').localeCompare(b.next?.dueDate ?? '9999')),
  };
}

/** Suggestions from the last ~4 months of debits; merchants already matched to an obligation are skipped. */
export async function emiSuggestions(
  ctx: RepoCtx,
  today: ISODate = todayIST(),
): Promise<{ suggestions: Suggestion[]; priceChanges: PriceChange[] }> {
  const txns = await listTxns(ctx, { from: addDays(today, -125), to: today });
  const debits = txns.filter((t) => t.direction === 'debit' && ['expense', 'emi'].includes(t.kind));
  const known = new Set(debits.filter((t) => t.emiInstalmentId && t.merchantId).map((t) => t.merchantId!));
  const dismissed = new Set<string>();
  for (const m of new Set(debits.map((t) => t.merchantId).filter((x): x is string => !!x))) {
    if (await alertFired(ctx, 'suggestion_dismissed', m)) dismissed.add(m);
  }
  const r = detectRecurring(
    debits.map((t) => ({
      id: t.id,
      date: t.date,
      amount: t.amount,
      payMethod: t.payMethod,
      accountId: t.accountId,
      merchantKey: t.merchantId,
      merchantName: t.merchantName,
      emiInstalmentId: t.emiInstalmentId,
    })),
    new Set([...known, ...dismissed]),
  );
  return r;
}

export async function dismissSuggestion(ctx: RepoCtx, merchantKey: string): Promise<void> {
  await logAlert(ctx, 'suggestion_dismissed', merchantKey);
}

/** All matched debits of an obligation, newest first (for the detail screen). */
export async function obligationTxns(ctx: RepoCtx, insts: InstalmentView[]): Promise<TxnView[]> {
  const ids = insts.flatMap((i) => i.paidTxnIds);
  if (!ids.length) return [];
  return listTxns(ctx, { ids });
}

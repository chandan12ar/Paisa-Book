/** Commits a v15 import plan (CLAUDE.md §15). Idempotent: legacy ids already present are skipped. */
import { train } from '../../core/categorise/bayes';
import type { ImportPlan } from '../../core/import/legacy-v15';
import { todayIST } from '../../core/dates';
import { forWhomFromCategoryName } from '../../core/quicktag/for-whom';
import { ulid } from '../../core/ids';
import { obligations } from '../schema';
import { loadBayes, saveBayes } from '../repos/bayes-store';
import { createAccount, listAccounts } from '../repos/accounts';
import { createCategory, listCategories, updateCategory } from '../repos/categories';
import {
  addGoal,
  addGoalPayment,
  addIncomeSource,
  addLend,
  addLendPayment,
  goalLegacyIds,
  lendLegacyIds,
  listIncomeSources,
  setBudget,
} from '../repos/money';
import { insertTxn, legacyIds } from '../repos/transactions';
import { withTransaction } from '../tx';
import type { RepoCtx } from '../types';

export interface ImportResult {
  txns: number;
  skippedExisting: number;
  categoriesCreated: number;
  lends: number;
  goals: number;
  obligations: number;
}

const PALETTE = ['#FF9F0A', '#64D2FF', '#BF5AF2', '#30D158', '#FF375F', '#5E5CE6', '#FFD60A'];
const IMPORTED_ACCOUNT = 'Imported (old app)';

export async function commitLegacyImport(ctx: RepoCtx, plan: ImportPlan): Promise<ImportResult> {
  return withTransaction(ctx, async () => {
    const res: ImportResult = { txns: 0, skippedExisting: 0, categoriesCreated: 0, lends: 0, goals: 0, obligations: 0 };

    const existingCats = await listCategories(ctx.db, { includeHidden: true });
    const catId = new Map<string, string>();
    const whoByCat = new Map<string, ReturnType<typeof forWhomFromCategoryName>>();
    for (const c of plan.categories) {
      const match = existingCats.find((e) => e.id === c.existingId || e.name.toLowerCase() === c.key);
      let id = match?.id;
      if (!id) {
        id = await createCategory(ctx.db, {
          name: c.name,
          emoji: c.emoji,
          color: PALETTE[res.categoriesCreated % PALETTE.length]!,
          group: 'Yours',
        });
        res.categoriesCreated++;
      }
      if (c.monthlyLimit != null) await updateCategory(ctx.db, id, { monthlyLimit: c.monthlyLimit });
      catId.set(c.key, id);
      // v15's Food – Self / Family / Friends already say who the money was for.
      const who = forWhomFromCategoryName(match?.name ?? c.name);
      if (who) whoByCat.set(id, who);
    }

    const accounts = await listAccounts(ctx, { includeArchived: true });
    const cashId = accounts.find((a) => a.type === 'cash')?.id ?? null;
    let importedId = accounts.find((a) => a.name === IMPORTED_ACCOUNT)?.id ?? null;
    const needsImported = plan.txns.some((t) => !t.cash);
    if (!importedId && needsImported)
      importedId = await createAccount(ctx, { name: IMPORTED_ACCOUNT, bank: 'other', type: 'wallet' });

    const seen = await legacyIds(ctx);
    const { model, ok: bayesOk } = await loadBayes(ctx);
    for (const t of plan.txns) {
      if (seen.has(t.legacyId)) {
        res.skippedExisting++;
        continue;
      }
      const categoryId = t.kind === 'income' ? 'cat_income' : t.categoryKey ? (catId.get(t.categoryKey) ?? null) : null;
      await insertTxn(ctx, {
        date: t.date,
        amount: t.amount,
        direction: t.direction,
        kind: t.kind,
        accountId: t.cash ? cashId : importedId,
        categoryId,
        payMethod: t.payMethod,
        note: t.note,
        tags: t.tags,
        splitGroupId: t.splitGroupId,
        source: 'legacy',
        reviewStatus: 'confirmed',
        legacyId: t.legacyId,
        forWhom: t.kind === 'expense' && categoryId ? (whoByCat.get(categoryId) ?? null) : null,
        taggedAt: new Date().toISOString(),
      });
      if (t.kind === 'expense' && categoryId)
        train(model, { merchant: null, vpa: null, note: t.note, amount: t.amount, date: t.date }, categoryId);
      res.txns++;
    }
    if (bayesOk) await saveBayes(ctx, model);

    for (const b of plan.budgets) await setBudget(ctx, b.month, b.amount, b.rollover);

    const lendIds = await lendLegacyIds(ctx);
    for (const l of plan.lends) {
      if (lendIds.has(l.legacyId)) continue;
      const id = await addLend(ctx, {
        person: l.person,
        direction: l.direction,
        amount: l.amount,
        date: l.date,
        dueDate: l.dueDate,
        note: l.note,
        legacyId: l.legacyId,
      });
      for (const p of l.payments) await addLendPayment(ctx, id, p.amount, p.date);
      res.lends++;
    }

    const goalIds = await goalLegacyIds(ctx);
    for (const g of plan.goals) {
      if (goalIds.has(g.legacyId)) continue;
      const id = await addGoal(ctx, { name: g.name, target: g.target, dueDate: g.dueDate, legacyId: g.legacyId });
      for (const p of g.payments) await addGoalPayment(ctx, id, p.amount, p.date);
      res.goals++;
    }

    const existingObl = new Set(
      (await ctx.db.select({ n: obligations.name }).from(obligations).all()).map((o) => o.n.toLowerCase()),
    );
    for (const o of plan.obligations) {
      if (existingObl.has(o.name.toLowerCase())) continue;
      await ctx.db.insert(obligations).values({
        id: ulid(),
        type: o.type,
        name: o.name,
        amount: o.amount,
        dueDay: o.dueDay,
        mandate: 'manual',
        matchKeywords: '[]',
        startDate: todayIST().slice(0, 7) + '-01',
      });
      res.obligations++;
    }
    const sources = new Set((await listIncomeSources(ctx)).map((s) => s.name.toLowerCase()));
    for (const s of plan.incomeSources) if (!sources.has(s.name.toLowerCase())) await addIncomeSource(ctx, s);
    return res;
  });
}

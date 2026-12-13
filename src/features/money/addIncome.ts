import { INCOME_CATEGORY_ID } from '../../core/categorise/defaults';
import { merchantKey } from '../../core/ingest/normalise';
import { findOrCreateMerchant } from '../../data/repos/merchants';
import { insertTxn } from '../../data/repos/transactions';
import { withTransaction } from '../../data/tx';
import type { RepoCtx } from '../../data/types';

/**
 * Quick income from the Money tab. Saved the way the entry form saves money received: a confirmed,
 * manual credit of kind income in the Income category, with "From" as the payee.
 */
export function addIncome(ctx: RepoCtx, input: { from: string; amount: number; date: string }): Promise<string> {
  return withTransaction(ctx, async () => {
    const name = input.from.trim();
    const key = name ? merchantKey(name, null) : null;
    const merchantId = key ? (await findOrCreateMerchant(ctx, key, name, null)).merchant.id : null;
    return insertTxn(ctx, {
      date: input.date,
      time: null,
      amount: input.amount,
      direction: 'credit',
      kind: 'income',
      merchantId,
      merchantRaw: merchantId ? null : name || null,
      categoryId: INCOME_CATEGORY_ID,
      payMethod: 'other',
      note: null,
      tags: [],
      source: 'manual',
      reviewStatus: 'confirmed',
      confidence: 100,
      excludedFromSpend: false,
      // Added by hand counts as looked at: Quick tag won't ask about it.
      taggedAt: new Date().toISOString(),
    });
  });
}

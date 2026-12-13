import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { planLegacyImport } from '../../../src/core/import/legacy-v15';
import { listLends, listGoals } from '../../../src/data/repos/money';
import { listTxns } from '../../../src/data/repos/transactions';
import { commitLegacyImport } from '../../../src/data/services/legacy-import';
import { makeTestCtx } from './testdb';

const sample = JSON.parse(readFileSync(join(__dirname, '../../fixtures/legacy/v15-sample.json'), 'utf8'));

describe('legacy import commit', () => {
  it('imports with exact totals and is idempotent on re-import', async () => {
    const ctx = await makeTestCtx();
    const plan = planLegacyImport(sample);
    const r1 = await commitLegacyImport(ctx, plan);
    expect(r1.txns).toBe(plan.txns.length);
    expect(r1.categoriesCreated).toBeGreaterThanOrEqual(2); // Commute, Pets (+ any unknown names); Gym is built in
    const rows = await listTxns(ctx);
    expect(rows.filter((r) => r.kind === 'expense').reduce((s, r) => s + r.amount, 0)).toBe(
      plan.txns.filter((t) => t.kind === 'expense').reduce((s, t) => s + t.amount, 0),
    );
    const r2 = await commitLegacyImport(ctx, plan);
    expect(r2.txns).toBe(0);
    expect(r2.skippedExisting).toBe(plan.txns.length);
    expect(await listTxns(ctx)).toHaveLength(rows.length);
    const lends = await listLends(ctx);
    expect(lends).toHaveLength(2);
    expect(lends.find((l) => l.direction === 'out')!.repaid).toBe(50000);
    expect((await listGoals(ctx))[0]!.saved).toBe(1500000);
    // v15's food categories say who the food was for; imports never pop up in Quick tag.
    const fam = rows.filter((r) => r.categoryId === 'cat_food_family');
    expect(fam.length).toBeGreaterThan(0);
    expect(fam.every((r) => r.forWhom === 'family' && r.taggedAt != null)).toBe(true);
    expect(rows.filter((r) => r.categoryId === 'cat_travel').every((r) => r.forWhom === null)).toBe(true);
  });
});

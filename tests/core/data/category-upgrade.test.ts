import { eq } from 'drizzle-orm';

import { emptyModel, train } from '../../../src/core/categorise/bayes';
import { DEFAULT_CATEGORIES, SEED_RULES, seedRuleId } from '../../../src/core/categorise/defaults';
import { planLegacyImport } from '../../../src/core/import/legacy-v15';
import { CATEGORY_SET_VERSION, LEGACY_DEFAULT_ORDER, V2_DEFAULT_ORDER } from '../../../src/core/categorise/upgrade';
import { loadBayes, saveBayes } from '../../../src/data/repos/bayes-store';
import { addUserRule, listCategories, listRuleRows, reorderCategories } from '../../../src/data/repos/categories';
import { findOrCreateMerchant } from '../../../src/data/repos/merchants';
import { getJson, getSetting, setSetting, SETTING_KEYS } from '../../../src/data/repos/settings';
import { getTxn, insertTxn, listTxns } from '../../../src/data/repos/transactions';
import { categories, categoryRules, merchants } from '../../../src/data/schema';
import { seed } from '../../../src/data/seed';
import { upgradeCategories } from '../../../src/data/services/category-upgrade';
import { commitLegacyImport } from '../../../src/data/services/legacy-import';
import type { RepoCtx } from '../../../src/data/types';
import { makeTestCtx } from './testdb';

/** The category rows an install made before Dec 2026 had (old names, colours and order, Fuel visible). */
async function seedOldInstall(ctx: RepoCtx): Promise<void> {
  const seeds = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  await ctx.db.insert(categories).values(
    LEGACY_DEFAULT_ORDER.map((id, i) => {
      const c = seeds.get(id)!;
      return {
        id,
        name: id === 'cat_fuel' ? 'Fuel' : (c.legacyNames?.[0] ?? c.name),
        emoji: c.emoji,
        color: id === 'cat_fuel' ? '#0A84FF' : (c.legacyColor ?? c.color),
        group: id === 'cat_ai_subs' ? 'Tech' : c.group,
        isBuiltIn: true,
        sortOrder: i,
      };
    }),
  );
  await ctx.db.insert(categoryRules).values([
    { id: seedRuleId('cat_fuel', 'petrol'), pattern: 'petrol', categoryId: 'cat_fuel', createdBy: 'system' },
    { id: seedRuleId('cat_fuel', 'hpcl'), pattern: 'hpcl', categoryId: 'cat_fuel', createdBy: 'system' },
    { id: seedRuleId('cat_travel', 'fastag'), pattern: 'fastag', categoryId: 'cat_travel', createdBy: 'system' },
  ]);
}

const base = { date: '2026-11-03', amount: 150000, direction: 'debit' as const, kind: 'expense' as const };

async function snapshot(ctx: RepoCtx) {
  return {
    cats: await ctx.db.select().from(categories).all(),
    rules: (await listRuleRows(ctx.db)).sort((a, b) => a.id.localeCompare(b.id)),
    merchants: await ctx.db.select().from(merchants).all(),
    version: await getSetting(ctx.db, SETTING_KEYS.categorySetVersion),
  };
}

describe('category set upgrade: fresh install', () => {
  it('gets the new set in the owner’s order, with Fuel hidden at the end', async () => {
    const ctx = await makeTestCtx();
    const all = await listCategories(ctx.db, { includeHidden: true });
    expect(all.map((c) => c.id)).toEqual([...DEFAULT_CATEGORIES.filter((c) => !c.hidden).map((c) => c.id), 'cat_fuel']);
    const visible = await listCategories(ctx.db);
    expect(visible.map((c) => c.name).slice(0, 6)).toEqual([
      'Futsal',
      'Food – Self',
      'Food – Family',
      'Food – Friends',
      'Mobile Recharge',
      'AI & Tech Subscriptions',
    ]);
    expect(visible.map((c) => c.name).slice(-3)).toEqual(['People', 'Income', 'Other']);
    expect(visible.some((c) => c.id === 'cat_fuel')).toBe(false);
    expect(await getSetting(ctx.db, SETTING_KEYS.categorySetVersion)).toBe(String(CATEGORY_SET_VERSION));
  });

  it('ships the fuel patterns on Vehicle and patterns for Gym, none for the hand-tagged ones', async () => {
    const ctx = await makeTestCtx();
    const rules = await listRuleRows(ctx.db);
    const on = (id: string) =>
      rules.filter((r) => r.categoryId === id && r.createdBy === 'system').map((r) => r.pattern);
    expect(on('cat_vehicle')).toEqual(expect.arrayContaining(['petrol', 'hpcl', 'indian oil', 'fastag', 'tyre']));
    expect(on('cat_gym')).toEqual(expect.arrayContaining(['gym', 'cultfit', 'fitness']));
    expect(on('cat_fuel')).toEqual([]);
    expect(on('cat_travel')).not.toContain('fastag');
    for (const id of ['cat_mysore_home', 'cat_shimoga_home', 'cat_appa', 'cat_bangalore']) expect(on(id)).toEqual([]);
  });
});

describe('category set upgrade: existing install', () => {
  it('renames, recolours and reorders built-ins still on the old defaults', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    await seed(ctx.db as never);
    const byId = new Map((await listCategories(ctx.db, { includeHidden: true })).map((c) => [c.id, c]));
    expect(byId.get('cat_utilities')!.name).toBe('Utilities');
    expect(byId.get('cat_health')!.name).toBe('Health & Medicine');
    expect(byId.get('cat_ai_subs')!.name).toBe('AI & Tech Subscriptions');
    expect(byId.get('cat_electronics')!.name).toBe('Electrical & Electronics');
    expect(byId.get('cat_savings')!.name).toBe('Savings & Investment');
    expect(byId.get('cat_emi')!.name).toBe('Loans & EMIs');
    expect(byId.get('cat_health')!.color).toBe('#5EEAD4');
    expect(byId.get('cat_people')!.color).toBe('#9FA8DA');
    expect(byId.get('cat_ai_subs')!.group).toBe('Tech');
    for (const id of [
      'cat_futsal',
      'cat_vehicle',
      'cat_gym',
      'cat_mysore_home',
      'cat_shimoga_home',
      'cat_appa',
      'cat_bangalore',
    ])
      expect(byId.get(id)).toBeTruthy();
    const order = (await listCategories(ctx.db)).map((c) => c.id);
    expect(order).toEqual(DEFAULT_CATEGORIES.filter((c) => !c.hidden).map((c) => c.id));
  });

  it('keeps his own renames and colours', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    await ctx.db.update(categories).set({ name: 'Doctor & Pharmacy' }).where(eq(categories.id, 'cat_health'));
    await ctx.db.update(categories).set({ color: '#123456' }).where(eq(categories.id, 'cat_gifts'));
    await seed(ctx.db as never);
    const byId = new Map((await listCategories(ctx.db, { includeHidden: true })).map((c) => [c.id, c]));
    expect(byId.get('cat_health')!.name).toBe('Doctor & Pharmacy');
    expect(byId.get('cat_gifts')!.color).toBe('#123456');
    expect(byId.get('cat_utilities')!.name).toBe('Utilities');
  });

  it('keeps his own order and slots the new categories in before People, Income and Other', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    const mine = ['cat_rent', ...LEGACY_DEFAULT_ORDER.filter((id) => id !== 'cat_rent')];
    await reorderCategories(ctx.db, mine);
    await seed(ctx.db as never);
    const order = (await listCategories(ctx.db)).map((c) => c.id);
    expect(order[0]).toBe('cat_rent');
    expect(order.slice(-10)).toEqual([
      'cat_futsal',
      'cat_bangalore',
      'cat_vehicle',
      'cat_gym',
      'cat_mysore_home',
      'cat_shimoga_home',
      'cat_appa',
      'cat_income',
      'cat_people',
      'cat_other',
    ]);
  });

  it('folds Fuel into Vehicle: entries, his rules, payee memory, the limit and what it learned', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    await ctx.db.update(categories).set({ monthlyLimit: 300000 }).where(eq(categories.id, 'cat_fuel'));
    const t1 = await insertTxn(ctx, { ...base, source: 'sms', categoryId: 'cat_fuel', reference: 'TEST0001' });
    const t2 = await insertTxn(ctx, { ...base, source: 'manual', categoryId: 'cat_fuel' });
    const t3 = await insertTxn(ctx, { ...base, source: 'manual', categoryId: 'cat_travel' });
    const ruleId = await addUserRule(ctx.db, 'ramesh bunk', 'cat_fuel');
    const { merchant } = await findOrCreateMerchant(ctx, 'vpa:test0042@ybl', 'TEST PETROL BUNK', null);
    await ctx.db.update(merchants).set({ defaultCategoryId: 'cat_fuel' }).where(eq(merchants.id, merchant.id));
    let model = emptyModel();
    model = train(model, { merchant: 'Test Petrol Bunk', vpa: null, note: null, amount: 150000 }, 'cat_fuel');
    model = train(model, { merchant: 'Test Petrol Bunk', vpa: null, note: null, amount: 150000 }, 'cat_fuel');
    model = train(model, { merchant: 'Test Cafe', vpa: null, note: null, amount: 15000 }, 'cat_food_self');
    await saveBayes(ctx, model);

    await seed(ctx.db as never);

    expect((await getTxn(ctx, t1))!.categoryId).toBe('cat_vehicle');
    expect((await getTxn(ctx, t2))!.categoryId).toBe('cat_vehicle');
    expect((await getTxn(ctx, t3))!.categoryId).toBe('cat_travel');
    const rules = await listRuleRows(ctx.db);
    expect(rules.find((r) => r.id === ruleId)!.categoryId).toBe('cat_vehicle');
    expect(rules.some((r) => r.categoryId === 'cat_fuel')).toBe(false);
    expect(rules.find((r) => r.pattern === 'petrol')!.categoryId).toBe('cat_vehicle');
    expect(rules.find((r) => r.pattern === 'fastag')!.categoryId).toBe('cat_vehicle');
    const m = await ctx.db.select().from(merchants).where(eq(merchants.id, merchant.id)).get();
    expect(m!.defaultCategoryId).toBe('cat_vehicle');
    const byId = new Map((await listCategories(ctx.db, { includeHidden: true })).map((c) => [c.id, c]));
    expect(byId.get('cat_vehicle')!.monthlyLimit).toBe(300000);
    expect(byId.get('cat_fuel')).toMatchObject({ hidden: true, monthlyLimit: null, name: 'Fuel' });

    // The learned model is encrypted, so its part waits for the first load.
    expect(await getJson(ctx.db, SETTING_KEYS.categoryMergesPending, [])).toEqual([['cat_fuel', 'cat_vehicle']]);
    const loaded = await loadBayes(ctx);
    expect(loaded.ok).toBe(true);
    expect(loaded.model.docs.cat_vehicle).toBe(2);
    expect(loaded.model.docs.cat_fuel).toBeUndefined();
    expect(loaded.model.docs.cat_food_self).toBe(1);
    expect(loaded.model.tokens.cat_vehicle!.petrol).toBe(2);
    expect(await getJson(ctx.db, SETTING_KEYS.categoryMergesPending, null)).toEqual([]);
    // Saved: the next load reads the merged model and does not merge again.
    expect((await loadBayes(ctx)).model.docs.cat_vehicle).toBe(2);
  });

  it('keeps a limit he already set on Vehicle', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    await ctx.db.update(categories).set({ monthlyLimit: 300000 }).where(eq(categories.id, 'cat_fuel'));
    await ctx.db.insert(categories).values({
      id: 'cat_vehicle',
      name: 'Vehicle',
      emoji: '🏍️',
      color: '#0A84FF',
      group: 'Getting Around',
      monthlyLimit: 500000,
    });
    await seed(ctx.db as never);
    const v = (await listCategories(ctx.db)).find((c) => c.id === 'cat_vehicle')!;
    expect(v.monthlyLimit).toBe(500000);
  });

  it('changes nothing when run again', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    await insertTxn(ctx, { ...base, source: 'manual', categoryId: 'cat_fuel' });
    await seed(ctx.db as never);
    const first = await snapshot(ctx);
    await seed(ctx.db as never);
    const again = await upgradeCategories(ctx.db);
    expect(again).toEqual({ upgraded: false, renamed: [], merged: [] });
    expect(await snapshot(ctx)).toEqual(first);
  });

  it('leaves Fuel alone once upgraded, if he brings it back', async () => {
    const ctx = await makeTestCtx();
    await ctx.db.update(categories).set({ hidden: false }).where(eq(categories.id, 'cat_fuel'));
    const id = await insertTxn(ctx, { ...base, source: 'manual', categoryId: 'cat_fuel' });
    await seed(ctx.db as never);
    expect((await getTxn(ctx, id))!.categoryId).toBe('cat_fuel');
    expect((await listCategories(ctx.db)).some((c) => c.id === 'cat_fuel')).toBe(true);
  });

  it('keeps built-in rules in step with the shipped list, and never touches his rules', async () => {
    const ctx = await makeTestCtx();
    await ctx.db
      .insert(categoryRules)
      .values({ id: 'rule_sys_cat_x_old', pattern: 'oldword', categoryId: 'cat_other', createdBy: 'system' });
    const mine = await addUserRule(ctx.db, 'my word', 'cat_fuel');
    await seed(ctx.db as never);
    const rows = await listRuleRows(ctx.db);
    const sys = rows
      .filter((r) => r.createdBy === 'system')
      .map((r) => r.id)
      .sort();
    expect(sys).toEqual(SEED_RULES.flatMap((r) => r.patterns.map((p) => seedRuleId(r.categoryId, p))).sort());
    expect(rows.find((r) => r.id === mine)!.categoryId).toBe('cat_fuel');
  });

  it('rolls back everything when a step fails, without stopping start-up, and tries again next time', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedOldInstall(ctx);
    // Payee memory that cannot be written makes the Fuel merge fail half way through.
    const { merchant } = await findOrCreateMerchant(ctx, 'vpa:test0043@ybl', 'TEST BUNK', null);
    await ctx.db.update(merchants).set({ defaultCategoryId: 'cat_fuel' }).where(eq(merchants.id, merchant.id));
    ctx.raw.exec(
      `CREATE TRIGGER block_merchants BEFORE UPDATE ON merchants BEGIN SELECT RAISE(ABORT, 'blocked'); END;`,
    );
    await expect(seed(ctx.db as never)).resolves.toBeUndefined();
    await expect(upgradeCategories(ctx.db)).rejects.toThrow(/merchants/);
    const health = (await listCategories(ctx.db, { includeHidden: true })).find((c) => c.id === 'cat_health')!;
    expect(health.name).toBe('Health / Medical');
    expect(await getSetting(ctx.db, SETTING_KEYS.categorySetVersion)).toBeNull();
    ctx.raw.exec(`DROP TRIGGER block_merchants;`);
    expect((await upgradeCategories(ctx.db)).upgraded).toBe(true);
    expect((await listCategories(ctx.db, { includeHidden: true })).find((c) => c.id === 'cat_fuel')!.hidden).toBe(true);
  });
});

describe('v15 import after the upgrade', () => {
  it('files old Fuel and Utilities (Bills) entries under Vehicle and Utilities, creating nothing new', async () => {
    const ctx = await makeTestCtx();
    const plan = planLegacyImport({
      v: 15,
      txs: [
        { id: 'f1', amt: 1500, cat: 'Fuel', pay: 'Cash', date: '2025-03-01' },
        { id: 'u1', amt: 900, cat: 'Utilities (Bills)', pay: 'Cash', date: '2025-03-02' },
      ],
    });
    const res = await commitLegacyImport(ctx, plan);
    expect(res.categoriesCreated).toBe(0);
    const rows = await listTxns(ctx);
    expect(rows.map((r) => r.categoryId).sort()).toEqual(['cat_utilities', 'cat_vehicle']);
  });
});

/** An install that already ran set version 2 (before Futsal was its own category). */
async function seedV2Install(ctx: RepoCtx, order: readonly string[] = V2_DEFAULT_ORDER): Promise<void> {
  const seeds = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));
  const ids = [...order, 'cat_fuel'];
  await ctx.db.insert(categories).values(
    ids.map((id, i) => {
      const c = seeds.get(id)!;
      return {
        id,
        name: c.name,
        emoji: c.emoji,
        color: c.color,
        group: c.group,
        isBuiltIn: true,
        hidden: id === 'cat_fuel',
        sortOrder: (i + 1) * 10,
      };
    }),
  );
  await setSetting(ctx.db, SETTING_KEYS.categorySetVersion, '2');
}

describe('category set upgrade: install already on set version 2', () => {
  it('adds Futsal at the top of an untouched order and keeps the rest as it was', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedV2Install(ctx);
    await seed(ctx.db as never);
    const order = (await listCategories(ctx.db)).map((c) => c.id);
    expect(order).toEqual(DEFAULT_CATEGORIES.filter((c) => !c.hidden).map((c) => c.id));
    expect(order[0]).toBe('cat_futsal');
    expect(order[1]).toBe('cat_food_self');
    expect(await getSetting(ctx.db, SETTING_KEYS.categorySetVersion)).toBe(String(CATEGORY_SET_VERSION));
  });

  it('keeps his own arrangement and puts only Futsal before People, Income and Other', async () => {
    const ctx = await makeTestCtx({ seed: false });
    const mine = ['cat_gym', 'cat_appa', ...V2_DEFAULT_ORDER.filter((id) => id !== 'cat_gym' && id !== 'cat_appa')];
    await seedV2Install(ctx, mine);
    await seed(ctx.db as never);
    const order = (await listCategories(ctx.db)).map((c) => c.id);
    expect(order.slice(0, 2)).toEqual(['cat_gym', 'cat_appa']);
    expect(order.slice(-4)).toEqual(['cat_futsal', 'cat_people', 'cat_income', 'cat_other']);
  });

  it('gives Futsal its own patterns', async () => {
    const ctx = await makeTestCtx({ seed: false });
    await seedV2Install(ctx);
    await seed(ctx.db as never);
    const rules = await listRuleRows(ctx.db);
    const futsal = rules.filter((r) => r.categoryId === 'cat_futsal').map((r) => r.pattern);
    expect(futsal).toEqual(expect.arrayContaining(['futsal', 'turf']));
  });
});

describe('neutral default names never touch an existing install', () => {
  // The place and family categories were first shipped under other names. Installs keep whatever name they
  // have: seed only inserts missing ids, and upgrades rename only names listed in legacyNames.
  const KEPT: Record<string, string> = {
    cat_bangalore: 'City D',
    cat_mysore_home: 'Place A',
    cat_shimoga_home: 'Place B',
    cat_appa: 'Person C',
  };

  for (const version of ['2', String(CATEGORY_SET_VERSION)]) {
    it(`keeps names, ids and entries on set version ${version}`, async () => {
      const ctx = await makeTestCtx({ seed: false });
      await seedV2Install(ctx);
      for (const [id, name] of Object.entries(KEPT))
        await ctx.db.update(categories).set({ name }).where(eq(categories.id, id));
      await setSetting(ctx.db, SETTING_KEYS.categorySetVersion, version);
      const txn = await insertTxn(ctx, { ...base, categoryId: 'cat_appa', source: 'manual' });

      await seed(ctx.db as never);
      await seed(ctx.db as never);

      const byId = new Map((await listCategories(ctx.db, { includeHidden: true })).map((c) => [c.id, c]));
      for (const [id, name] of Object.entries(KEPT)) expect(byId.get(id)?.name).toBe(name);
      expect((await getTxn(ctx, txn))?.categoryId).toBe('cat_appa');
    });
  }

  it('gives a fresh install the neutral names', async () => {
    const ctx = await makeTestCtx();
    const byId = new Map((await listCategories(ctx.db)).map((c) => [c.id, c.name]));
    expect([
      byId.get('cat_mysore_home'),
      byId.get('cat_shimoga_home'),
      byId.get('cat_appa'),
      byId.get('cat_bangalore'),
    ]).toEqual(['Family Home', 'Second Home', 'Family Support', 'City Trips']);
  });
});

/**
 * The learned category model. Its tokens come from payee names, UPI handles and notes, so it is
 * field-encrypted like those columns (CLAUDE.md §13.2), not stored as plain JSON.
 */
import { emptyModel, type BayesModel } from '../../core/categorise/bayes';
import { mergeBayesCategory } from '../../core/categorise/upgrade';
import { safeLog } from '../../security/privacy';
import { encryptField, readField } from '../../security/fieldcrypt';
import type { RepoCtx } from '../types';
import { getJson, getSetting, setJson, setSetting, SETTING_KEYS } from './settings';

const AAD = ['settings', 'value', SETTING_KEYS.bayes] as const;

export interface LoadedBayes {
  model: BayesModel;
  /** False when the stored model could not be read: callers must not save over it. */
  ok: boolean;
}

export async function loadBayes(ctx: RepoCtx): Promise<LoadedBayes> {
  const raw = await getSetting(ctx.db, SETTING_KEYS.bayes);
  if (raw == null || raw === '') return { model: emptyModel(), ok: true };
  let m: BayesModel;
  try {
    const json = readField(ctx.keys.dataKey, AAD[0], AAD[1], AAD[2], raw) ?? '';
    m = JSON.parse(json) as BayesModel;
    if (!m || typeof m !== 'object' || typeof m.docs !== 'object') throw new Error('bad shape');
  } catch (e) {
    safeLog('bayes model unreadable', String(e));
    return { model: emptyModel(), ok: false };
  }
  return { model: await applyPendingMerges(ctx, m), ok: true };
}

/**
 * A category folded into another at start-up (Fuel → Vehicle) also moves its learned counts. Start-up has
 * no keys to decrypt the model, so it leaves the merge pending and the first load here finishes it.
 */
async function applyPendingMerges(ctx: RepoCtx, model: BayesModel): Promise<BayesModel> {
  const pending = await getJson<unknown>(ctx.db, SETTING_KEYS.categoryMergesPending, []);
  if (!Array.isArray(pending) || pending.length === 0) return model;
  let m = model;
  for (const p of pending) {
    if (Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string') m = mergeBayesCategory(m, p[0], p[1]);
  }
  await saveBayes(ctx, m);
  await setJson(ctx.db, SETTING_KEYS.categoryMergesPending, []);
  return m;
}

export async function saveBayes(ctx: RepoCtx, model: BayesModel): Promise<void> {
  await setSetting(
    ctx.db,
    SETTING_KEYS.bayes,
    encryptField(ctx.keys.dataKey, AAD[0], AAD[1], AAD[2], JSON.stringify(model)),
  );
}

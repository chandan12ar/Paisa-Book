/**
 * The learned category model. Its tokens come from payee names, UPI handles and notes, so it is
 * field-encrypted like those columns (CLAUDE.md §13.2), not stored as plain JSON.
 */
import { emptyModel, type BayesModel } from '../../core/categorise/bayes';
import { safeLog } from '../../security/privacy';
import { encryptField, readField } from '../../security/fieldcrypt';
import type { RepoCtx } from '../types';
import { getSetting, setSetting, SETTING_KEYS } from './settings';

const AAD = ['settings', 'value', SETTING_KEYS.bayes] as const;

export interface LoadedBayes {
  model: BayesModel;
  /** False when the stored model could not be read: callers must not save over it. */
  ok: boolean;
}

export async function loadBayes(ctx: RepoCtx): Promise<LoadedBayes> {
  const raw = await getSetting(ctx.db, SETTING_KEYS.bayes);
  if (raw == null || raw === '') return { model: emptyModel(), ok: true };
  try {
    const json = readField(ctx.keys.dataKey, AAD[0], AAD[1], AAD[2], raw) ?? '';
    const m = JSON.parse(json) as BayesModel;
    if (!m || typeof m !== 'object' || typeof m.docs !== 'object') throw new Error('bad shape');
    return { model: m, ok: true };
  } catch (e) {
    safeLog('bayes model unreadable', String(e));
    return { model: emptyModel(), ok: false };
  }
}

export async function saveBayes(ctx: RepoCtx, model: BayesModel): Promise<void> {
  await setSetting(
    ctx.db,
    SETTING_KEYS.bayes,
    encryptField(ctx.keys.dataKey, AAD[0], AAD[1], AAD[2], JSON.stringify(model)),
  );
}

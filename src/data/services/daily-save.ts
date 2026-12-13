import { cleanDailySave, recordSave, type DailySave } from '../../core/habits/daily-save';
import type { ISODate } from '../../core/dates';
import { getJson, setJson, SETTING_KEYS } from '../repos/settings';
import type { RepoCtx } from '../types';

export async function loadDailySave(ctx: RepoCtx): Promise<DailySave> {
  return cleanDailySave(await getJson<unknown>(ctx.db, SETTING_KEYS.dailySave, null));
}

/** Records what was put aside on `date` (0 clears that day). */
export async function saveForDay(ctx: RepoCtx, date: ISODate, amount: number, today: ISODate): Promise<DailySave> {
  const next = recordSave(await loadDailySave(ctx), date, amount, today);
  await setJson(ctx.db, SETTING_KEYS.dailySave, next);
  return next;
}

export async function setDailyTarget(ctx: RepoCtx, target: number): Promise<DailySave> {
  const cur = await loadDailySave(ctx);
  const next = { ...cur, target: Math.max(1, Math.round(target)) };
  await setJson(ctx.db, SETTING_KEYS.dailySave, next);
  return next;
}

import { eq } from 'drizzle-orm';

import { settings } from '../schema';
import type { AppDb } from '../types';

export async function getSetting(db: AppDb, key: string): Promise<string | null> {
  const row = await db.select().from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? null;
}

export async function setSetting(db: AppDb, key: string, value: string): Promise<void> {
  await db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
}

export async function getJson<T>(db: AppDb, key: string, fallback: T): Promise<T> {
  const v = await getSetting(db, key);
  if (v == null) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
}

export async function setJson(db: AppDb, key: string, value: unknown): Promise<void> {
  await setSetting(db, key, JSON.stringify(value));
}

export const SETTING_KEYS = {
  bayes: 'bayes_model',
  countEmisAsSpend: 'count_emis_as_spend',
  rolloverSince: 'rollover_since',
  relayUrl: 'relay_url',
  relayLastSync: 'relay_last_sync',
  relayLastMessage: 'relay_last_message',
  relayLastError: 'relay_last_error',
  notifyPrefs: 'notify_prefs',
  hideNotificationAmounts: 'hide_notification_amounts',
  onboardingDone: 'onboarding_done',
  lockEnabled: 'lock_enabled',
  monthlySavingsGoal: 'monthly_savings_goal',
  lastBackupAt: 'last_backup_at',
  planMoney: 'plan_money',
  repayStrategy: 'repay_strategy',
  /** Which default category set this install has been moved to (src/data/services/category-upgrade.ts). */
  categorySetVersion: 'category_set_version',
  /** Category merges (JSON [from, to][]) still to apply to the learned model; applied when it next loads. */
  categoryMergesPending: 'category_merges_pending',
  /** The daily saving habit (src/core/habits/daily-save.ts). */
  dailySave: 'daily_save',
} as const;

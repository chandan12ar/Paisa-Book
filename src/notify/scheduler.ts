/** expo-notifications adapter: rebuilds the rolling window and fires deduped immediate alerts. */
import * as Notifications from 'expo-notifications';

import { addDays, todayIST } from '../core/dates';
import { listAccounts } from '../data/repos/accounts';
import { alertFired, listInstalments, logAlert } from '../data/repos/obligations';
import { getJson, getSetting, SETTING_KEYS } from '../data/repos/settings';
import { listTxns } from '../data/repos/transactions';
import { emiOverview } from '../data/services/emi';
import type { RepoCtx } from '../data/types';
import { safeLog } from '../security/privacy';
import {
  buildPlan,
  DEFAULT_PREFS,
  doubleAlert,
  missedAlert,
  paidAlert,
  type ImmediateAlert,
  type NotifyPrefs,
  type PlannedNote,
} from './plan';

Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

export async function loadPrefs(ctx: RepoCtx): Promise<{ prefs: NotifyPrefs; hide: boolean }> {
  const prefs = { ...DEFAULT_PREFS, ...(await getJson<Partial<NotifyPrefs>>(ctx.db, SETTING_KEYS.notifyPrefs, {})) };
  const hide = (await getSetting(ctx.db, SETTING_KEYS.hideNotificationAmounts)) === '1';
  return { prefs, hide };
}

export async function notificationsAllowed(): Promise<boolean> {
  const p = await Notifications.getPermissionsAsync();
  return p.granted;
}

/** Asks iOS once; only from a button the user pressed. */
export async function requestNotificationPermission(): Promise<boolean> {
  const p = await Notifications.requestPermissionsAsync({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
  return p.granted;
}

const CHANNEL: Record<string, string> = {
  nach: 'AutoPay',
  upi: 'UPI',
  card: 'card',
  netbanking: 'net banking',
  cash: 'cash',
  atm: 'ATM',
  other: '',
};

let running: Promise<PlannedNote[]> | null = null;
let lastProblem: string | null = null;

/** A plain sentence when the last rebuild could not schedule some or all reminders; null when it went through. */
export function lastNotifyProblem(): string | null {
  return lastProblem;
}

/** Rebuild everything: cancel the app's scheduled notes, schedule the next ≤ 50, fire new urgent alerts once. */
export function syncNotifications(ctx: RepoCtx): Promise<PlannedNote[]> {
  if (running) return running;
  running = (async () => {
    try {
      if (!(await notificationsAllowed())) return [];
      const { prefs, hide } = await loadPrefs(ctx);
      const ov = await emiOverview(ctx);
      const accounts = new Map((await listAccounts(ctx, { includeArchived: true })).map((a) => [a.id, a.label]));
      const dues = ov.cards.flatMap((c) =>
        ov.upcoming
          .filter((u) => u.obligation.id === c.obligation.id)
          .map((u) => ({
            instalmentId: u.instalment.id,
            name: c.obligation.name,
            amount: u.instalment.amount ?? c.obligation.amount,
            dueDate: u.instalment.dueDate,
            accountLabel: c.obligation.debitAccountId ? (accounts.get(c.obligation.debitAccountId) ?? null) : null,
            mandate: c.obligation.mandate,
            remindDays: c.obligation.remindDays,
          })),
      );
      // ov.upcoming covers 30 days; reminders for days 31–60 come in on a later rebuild.
      const plan = buildPlan({
        now: new Date(),
        prefs,
        hideAmounts: hide,
        dues,
        shortfalls: ov.needs
          .filter((n) => n.status === 'short')
          .map((n) => ({
            accountId: n.accountId,
            accountLabel: n.label,
            short: n.short,
            count: n.items.length,
            firstDue: n.firstDue,
          })),
      });
      await Notifications.cancelAllScheduledNotificationsAsync();
      let failed = 0;
      for (const n of plan) {
        // One bad reminder must not stop the rest from being scheduled.
        try {
          await Notifications.scheduleNotificationAsync({
            identifier: n.key,
            content: { title: n.title, body: n.body, data: { url: n.url } },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: n.at },
          });
        } catch (e) {
          failed++;
          safeLog('schedule one failed', String(e));
        }
      }
      lastProblem = failed ? `${failed} of ${plan.length} reminders could not be scheduled.` : null;

      const immediate: ImmediateAlert[] = [];
      for (const a of ov.alerts) {
        if (a.instalment.status === 'double_debited' && prefs.double) {
          const txns = await listTxns(ctx, { ids: a.instalment.paidTxnIds });
          immediate.push(
            doubleAlert(
              {
                instalmentId: a.instalment.id,
                name: a.obligation.name,
                amount: a.instalment.amount ?? a.obligation.amount,
                times: txns.map((t) => ({ time: t.time, channel: CHANNEL[t.payMethod] ?? '' })),
                accountLabel: a.obligation.debitAccountId ? (accounts.get(a.obligation.debitAccountId) ?? null) : null,
              },
              hide,
            ),
          );
        } else if (
          a.instalment.status === 'missed' &&
          prefs.missed &&
          a.instalment.dueDate >= addDays(todayIST(), -14)
        ) {
          immediate.push(
            missedAlert(
              { instalmentId: a.instalment.id, name: a.obligation.name, dueDate: a.instalment.dueDate },
              hide,
            ),
          );
        }
      }
      if (prefs.paid) {
        const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
        const recent = await listInstalments(ctx, { statuses: ['paid'], from: addDays(todayIST(), -10) });
        for (const i of recent) {
          if (!i.resolvedAt || i.resolvedAt < since || !i.paidTxnIds.length) continue;
          const o = ov.cards.find((c) => c.obligation.id === i.obligationId)?.obligation;
          if (o) immediate.push(paidAlert({ instalmentId: i.id, name: o.name, amount: i.amount ?? o.amount }, hide));
        }
      }
      for (const al of immediate) {
        if (await alertFired(ctx, 'notify', al.key)) continue;
        await Notifications.scheduleNotificationAsync({
          content: { title: al.title, body: al.body, data: { url: al.url } },
          trigger: null,
        });
        await logAlert(ctx, 'notify', al.key);
      }
      return plan;
    } catch (e) {
      safeLog('notification sync failed', String(e));
      lastProblem = 'Reminders could not be scheduled just now. Open this screen again to retry.';
      return [];
    } finally {
      running = null;
    }
  })();
  return running;
}

/** Debug list for the acceptance check ("inspect list in a debug screen"). */
export async function scheduledList(): Promise<{ id: string; title: string; date: string | null }[]> {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map((n) => {
    const trig = n.trigger as { value?: number; date?: number } | null;
    const ms = trig?.value ?? trig?.date ?? null;
    return { id: n.identifier, title: n.content.title ?? '', date: ms ? new Date(ms).toISOString() : null };
  });
}

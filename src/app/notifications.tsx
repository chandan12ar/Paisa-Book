import { useState } from 'react';
import { Switch } from 'react-native';

import { HOST_COPY } from '../config/host';
import { appCtx } from '../data/app-ctx';
import { getJson, getSetting, setJson, setSetting, SETTING_KEYS } from '../data/repos/settings';
import { useData } from '../hooks/useData';
import { DEFAULT_PREFS, type NotifyPrefs } from '../notify/plan';
import { lastNotifyProblem, scheduledList, syncNotifications } from '../notify/scheduler';
import { safeLog } from '../security/privacy';
import { Banner, Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';
import { useTheme } from '../ui/theme';

const ROWS: { key: keyof NotifyPrefs; title: string; subtitle: string; icon: string }[] = [
  { key: 'emiReminders', title: 'EMI and bill reminders', subtitle: 'Days before, as set on each EMI', icon: 'alarm' },
  {
    key: 'shortfall',
    title: 'Account running short',
    subtitle: 'The day before an EMI the balance can’t cover',
    icon: 'wallet',
  },
  { key: 'double', title: 'EMI taken twice', subtitle: 'Right away, with a dispute note', icon: 'copy' },
  { key: 'missed', title: 'EMI not seen', subtitle: 'After the grace days', icon: 'alert-circle' },
  { key: 'paid', title: 'EMI paid', subtitle: 'A tick when the debit matches', icon: 'checkmark-circle' },
  { key: 'weeklyReview', title: 'Weekly review', subtitle: 'Sundays at 8 PM', icon: 'calendar' },
];

export default function NotificationsScreen() {
  const t = useTheme();
  const [list, setList] = useState<{ id: string; title: string; date: string | null }[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { data, reload } = useData(async (ctx) => ({
    prefs: { ...DEFAULT_PREFS, ...(await getJson<Partial<NotifyPrefs>>(ctx.db, SETTING_KEYS.notifyPrefs, {})) },
    hide: (await getSetting(ctx.db, SETTING_KEYS.hideNotificationAmounts)) === '1',
  }));
  if (!data) return <Screen>{null}</Screen>;

  const save = async (prefs: NotifyPrefs, hide: boolean) => {
    try {
      const ctx = appCtx();
      await setJson(ctx.db, SETTING_KEYS.notifyPrefs, prefs);
      await setSetting(ctx.db, SETTING_KEYS.hideNotificationAmounts, hide ? '1' : '0');
      reload();
      await syncNotifications(ctx);
      setProblem(lastNotifyProblem());
    } catch (e) {
      safeLog('notify prefs save failed', String(e));
      setProblem('That setting did not save. Try again.');
    }
  };

  return (
    <Screen>
      <SectionHeader title="Alerts" />
      <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
        {ROWS.map((r) => (
          <ListRow
            key={r.key}
            title={r.title}
            subtitle={r.subtitle}
            icon={r.icon}
            right={
              <Switch
                accessibilityLabel={r.title}
                value={!!data.prefs[r.key]}
                onValueChange={(v) => void save({ ...data.prefs, [r.key]: v }, data.hide)}
              />
            }
          />
        ))}
      </Card>
      <SectionHeader title="Privacy" />
      <Card>
        <ListRow
          icon="eye-off"
          title="Hide amounts and names"
          subtitle="Lock screen shows “EMI due tomorrow” only"
          right={
            <Switch
              accessibilityLabel="Hide amounts and names in notifications"
              value={data.hide}
              onValueChange={(v) => void save(data.prefs, v)}
            />
          }
        />
        <Text variant="footnote" tone="tertiary">
          {`Quiet hours ${data.prefs.quietStart} to ${data.prefs.quietEnd}: anything that isn't urgent waits until morning.`}
        </Text>
      </Card>
      <SectionHeader title="Scheduled now" />
      <Card>
        <Button
          label="Show scheduled reminders"
          kind="secondary"
          onPress={() => {
            syncNotifications(appCtx())
              .then(() => scheduledList().then(setList))
              .then(() => setProblem(lastNotifyProblem()))
              .catch((e: unknown) => {
                safeLog('scheduled list failed', String(e));
                setProblem('Could not read the scheduled reminders. Try again.');
              });
          }}
        />
        {problem ? <Banner tone="warn" title="Some reminders are missing" line={problem} /> : null}
        {list ? (
          list.length ? (
            list.map((n) => (
              <ListRow
                key={n.id}
                icon="time"
                iconColor={t.colors.info}
                title={n.title}
                subtitle={n.date ? new Date(n.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Now'}
              />
            ))
          ) : (
            <Text tone="secondary">{HOST_COPY.notificationsOff}</Text>
          )
        ) : null}
      </Card>
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';

import { useState } from 'react';
import { Switch } from 'react-native';

import { appCtx } from '../data/app-ctx';
import { getJson, getSetting, setJson, setSetting, SETTING_KEYS } from '../data/repos/settings';
import { useData } from '../hooks/useData';
import { DEFAULT_PREFS, type NotifyPrefs } from '../notify/plan';
import { scheduledList, syncNotifications } from '../notify/scheduler';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';

const ROWS: { key: keyof NotifyPrefs; title: string; subtitle: string }[] = [
  { key: 'emiReminders', title: 'EMI and bill reminders', subtitle: 'Days before, as set on each EMI' },
  { key: 'shortfall', title: 'Account running short', subtitle: 'The day before an EMI the balance can’t cover' },
  { key: 'double', title: 'EMI taken twice', subtitle: 'Right away, with a dispute note' },
  { key: 'missed', title: 'EMI not seen', subtitle: 'After the grace days' },
  { key: 'paid', title: 'EMI paid', subtitle: 'A tick when the debit matches' },
  { key: 'weeklyReview', title: 'Weekly review', subtitle: 'Sundays at 8 PM' },
];

export default function NotificationsScreen() {
  const [list, setList] = useState<{ id: string; title: string; date: string | null }[] | null>(null);
  const { data, reload } = useData(async (ctx) => ({
    prefs: { ...DEFAULT_PREFS, ...(await getJson<Partial<NotifyPrefs>>(ctx.db, SETTING_KEYS.notifyPrefs, {})) },
    hide: (await getSetting(ctx.db, SETTING_KEYS.hideNotificationAmounts)) === '1',
  }));
  if (!data) return <Screen title="Notifications">{null}</Screen>;

  const save = async (prefs: NotifyPrefs, hide: boolean) => {
    const ctx = appCtx();
    await setJson(ctx.db, SETTING_KEYS.notifyPrefs, prefs);
    await setSetting(ctx.db, SETTING_KEYS.hideNotificationAmounts, hide ? '1' : '0');
    reload();
    await syncNotifications(ctx);
  };

  return (
    <Screen title="Notifications">
      <Card>
        {ROWS.map((r) => (
          <ListRow
            key={r.key}
            title={r.title}
            subtitle={r.subtitle}
            right={<Switch accessibilityLabel={r.title} value={!!data.prefs[r.key]} onValueChange={(v) => void save({ ...data.prefs, [r.key]: v }, data.hide)} />}
          />
        ))}
      </Card>
      <SectionHeader title="Privacy" />
      <Card>
        <ListRow
          title="Hide amounts and names"
          subtitle="Lock screen shows “EMI due tomorrow” only"
          right={<Switch accessibilityLabel="Hide amounts and names in notifications" value={data.hide} onValueChange={(v) => void save(data.prefs, v)} />}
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
            void syncNotifications(appCtx()).then(() => scheduledList().then(setList));
          }}
        />
        {list ? (
          list.length ? (
            list.map((n) => <ListRow key={n.id} title={n.title} subtitle={n.date ? new Date(n.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'Now'} />)
          ) : (
            <Text tone="secondary">Nothing scheduled. Allow notifications from the EMIs tab first.</Text>
          )
        ) : null}
      </Card>
    </Screen>
  );
}

import { router } from 'expo-router';
import { Switch } from 'react-native';

import { APP_NAME } from '../../config/app';
import { authenticate } from '../../security/lock';
import { useUiStore, type ThemePref } from '../../state/ui-store';
import { Card, ListRow, Screen, SectionHeader, Segmented, Text } from '../../ui/components';

const THEMES: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

export default function More() {
  const { themePref, setThemePref, privacyMode, togglePrivacy, lockEnabled, setLockEnabled } = useUiStore();
  return (
    <Screen title="More">
      <SectionHeader title="Capture" />
      <Card>
        <ListRow
          title="Auto-capture"
          subtitle="Pair with your relay, set up the Shortcut"
          onPress={() => router.push('/relay')}
        />
        <ListRow
          title="Inbox"
          subtitle="Paste messages, see what was understood"
          onPress={() => router.push('/inbox')}
        />
        <ListRow
          title="To check"
          subtitle="Transactions that need a second look"
          onPress={() => router.push('/review')}
        />
      </Card>
      <SectionHeader title="Your money" />
      <Card>
        <ListRow
          title="Money"
          subtitle="Budget, payday, lent and borrowed, goals"
          onPress={() => router.push('/money')}
        />
        <ListRow title="Accounts" subtitle="Banks, cards, cash and wallets" onPress={() => router.push('/accounts')} />
        <ListRow
          title="Categories"
          subtitle="Rename, hide, reorder, add your own rules"
          onPress={() => router.push('/categories')}
        />
        <ListRow
          title="Backup and restore"
          subtitle="Encrypted copy you save to Files"
          onPress={() => router.push('/backup')}
        />
        <ListRow
          title="Data and privacy"
          subtitle="Import, export CSV, delete everything"
          onPress={() => router.push('/data')}
        />
      </Card>
      <SectionHeader title="Reminders" />
      <Card>
        <ListRow
          title="Notifications"
          subtitle="EMI reminders, alerts, quiet hours"
          onPress={() => router.push('/notifications')}
        />
        <ListRow title="Weekly review" subtitle="Your week in money" onPress={() => router.push('/weekly')} />
      </Card>
      <SectionHeader title="Appearance" />
      <Card>
        <Segmented
          value={themePref}
          options={THEMES.map((th) => ({ value: th.key, label: th.label }))}
          onChange={setThemePref}
          accessibilityLabel="Appearance"
        />
      </Card>
      <SectionHeader title="Privacy" />
      <Card>
        <ListRow
          title="Hide amounts"
          subtitle="Shows ₹•••• everywhere"
          right={<Switch value={privacyMode} onValueChange={togglePrivacy} accessibilityLabel="Hide amounts" />}
        />
        <ListRow
          title="Lock with phone passcode"
          subtitle="Asks when you open Paisa Book and after 1 minute away"
          right={
            <Switch
              value={lockEnabled}
              onValueChange={(on) => {
                // Turning protection off needs the passcode, so someone holding an unlocked phone cannot do it.
                if (on) setLockEnabled(true);
                else void authenticate().then((ok) => ok && setLockEnabled(false));
              }}
              accessibilityLabel="Lock with phone passcode"
            />
          }
        />
      </Card>
      <Text variant="footnote" tone="tertiary" style={{ textAlign: 'center' }}>
        {APP_NAME} · no accounts, no analytics, no ads
      </Text>
    </Screen>
  );
}

import Constants from 'expo-constants';
import { router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Switch, View } from 'react-native';

import { APP_NAME, APP_TAGLINE } from '../../config/app';
import { authenticate } from '../../security/lock';
import { useUiStore, type ThemePref } from '../../state/ui-store';
import { Card, ListRow, Screen, SectionHeader, Segmented, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const THEMES: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

interface Row {
  title: string;
  subtitle: string;
  icon: string;
  href: Href;
}

/** Settings rows grouped by what they are for. Every href is a real screen under src/app. */
const SECTIONS: { title: string; tone: number; rows: Row[] }[] = [
  {
    title: 'Capture',
    tone: 0,
    rows: [
      {
        title: 'Auto-capture',
        subtitle: 'Bank SMS through your relay and Shortcut',
        icon: 'flash',
        href: '/relay',
      },
      {
        title: 'Paste SMS',
        subtitle: 'Paste messages, see what was understood',
        icon: 'clipboard',
        href: '/inbox',
      },
      {
        title: 'Review queue',
        subtitle: 'Entries that need a second look',
        icon: 'checkmark-done-circle',
        href: '/review',
      },
    ],
  },
  {
    title: 'Money',
    tone: 2,
    rows: [
      { title: 'Accounts', subtitle: 'Banks, cards, cash and wallets', icon: 'business', href: '/accounts' },
      {
        title: 'Categories',
        subtitle: 'Rename, hide, reorder, add your own rules',
        icon: 'pricetags',
        href: '/categories',
      },
      { title: 'Budget and goals', subtitle: 'Monthly budget, payday, savings goals', icon: 'flag', href: '/money' },
      { title: 'Lend and borrow', subtitle: 'Who owes whom, and settling up', icon: 'people', href: '/money' },
    ],
  },
  {
    title: 'Reminders and reviews',
    tone: 3,
    rows: [
      {
        title: 'Notifications',
        subtitle: 'EMI reminders, alerts, quiet hours',
        icon: 'notifications',
        href: '/notifications',
      },
      { title: 'Weekly review', subtitle: 'Your week in money', icon: 'calendar', href: '/weekly' },
    ],
  },
  {
    title: 'Data',
    tone: 6,
    rows: [
      { title: 'Import old data', subtitle: 'From your earlier tracker', icon: 'cloud-download', href: '/import' },
      {
        title: 'Export CSV',
        subtitle: 'Spreadsheet copy, and delete everything',
        icon: 'document-text',
        href: '/data',
      },
      {
        title: 'Backup and restore',
        subtitle: 'Encrypted copy you save to Files',
        icon: 'archive',
        href: '/backup',
      },
    ],
  },
];

function Divided({ children }: { children: ReactNode[] }) {
  const t = useTheme();
  return (
    <>
      {children.map((c, i) => (
        <View
          key={i}
          style={i < children.length - 1 ? { borderBottomWidth: 1, borderBottomColor: t.colors.border } : undefined}
        >
          {c}
        </View>
      ))}
    </>
  );
}

export default function More() {
  const t = useTheme();
  const { themePref, setThemePref, privacyMode, togglePrivacy, lockEnabled, setLockEnabled } = useUiStore();
  const version = Constants.expoConfig?.version ?? '';
  return (
    <Screen title="More">
      {SECTIONS.map((s) => (
        <View key={s.title} style={{ gap: t.spacing.s2 }}>
          <SectionHeader title={s.title} />
          <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
            <Divided>
              {s.rows.map((r) => (
                <ListRow
                  key={r.title}
                  title={r.title}
                  subtitle={r.subtitle}
                  icon={r.icon}
                  iconColor={t.colors.series[s.tone]}
                  chevron
                  accessibilityLabel={`${r.title}. ${r.subtitle}`}
                  onPress={() => router.push(r.href)}
                />
              ))}
            </Divided>
          </Card>
        </View>
      ))}

      <View style={{ gap: t.spacing.s2 }}>
        <SectionHeader title="Security and privacy" />
        <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
          <Divided>
            {[
              <ListRow
                key="lock"
                title="App lock"
                subtitle="Phone passcode when you open the app and after 1 minute away"
                icon="lock-closed"
                iconColor={t.colors.series[7]}
                right={
                  <Switch
                    value={lockEnabled}
                    onValueChange={(on) => {
                      // Turning protection off needs the passcode, so someone holding an unlocked phone cannot do it.
                      if (on) setLockEnabled(true);
                      else void authenticate().then((ok) => ok && setLockEnabled(false));
                    }}
                    accessibilityLabel="App lock with phone passcode"
                  />
                }
              />,
              <ListRow
                key="hide"
                title="Hide amounts"
                subtitle="Shows ₹•••• everywhere"
                icon="eye-off"
                iconColor={t.colors.series[7]}
                right={<Switch value={privacyMode} onValueChange={togglePrivacy} accessibilityLabel="Hide amounts" />}
              />,
            ]}
          </Divided>
        </Card>
      </View>

      <View style={{ gap: t.spacing.s2 }}>
        <SectionHeader title="Appearance" />
        <Card>
          <Segmented
            value={themePref}
            options={THEMES.map((th) => ({ value: th.key, label: th.label }))}
            onChange={setThemePref}
            accessibilityLabel="Appearance"
          />
        </Card>
      </View>

      <View style={{ gap: t.spacing.s2 }}>
        <SectionHeader title="About" />
        <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
          <Divided>
            {[
              <ListRow
                key="version"
                title={APP_NAME}
                subtitle={APP_TAGLINE}
                icon="book"
                iconColor={t.colors.primary}
                right={
                  version ? (
                    <Text variant="footnote" tone="secondary">
                      {`Version ${version}`}
                    </Text>
                  ) : undefined
                }
              />,
              <ListRow
                key="privacy"
                title="Your data stays on this phone"
                subtitle="No account, no analytics, no ads. Bank messages reach the app only through your own encrypted relay."
                icon="shield-checkmark"
                iconColor={t.colors.success}
              />,
            ]}
          </Divided>
        </Card>
      </View>
    </Screen>
  );
}

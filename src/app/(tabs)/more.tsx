import { router } from 'expo-router';
import { Switch, View } from 'react-native';

import { APP_NAME } from '../../config/app';
import { useUiStore, type ThemePref } from '../../state/ui-store';
import { Card, ListRow, Screen, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const THEMES: { key: ThemePref; label: string }[] = [
  { key: 'system', label: 'System' },
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
];

export default function More() {
  const t = useTheme();
  const { themePref, setThemePref, privacyMode, togglePrivacy } = useUiStore();
  return (
    <Screen title="More">
      <SectionHeader title="Capture" />
      <Card>
        <ListRow title="Auto-capture" subtitle="Pair with your relay, set up the Shortcut" onPress={() => router.push('/relay')} />
        <ListRow title="Inbox" subtitle="Paste messages, see what was understood" onPress={() => router.push('/inbox')} />
      </Card>
      <SectionHeader title="Appearance" />
      <Card>
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }} accessibilityRole="radiogroup">
          {THEMES.map((th) => (
            <Text
              key={th.key}
              onPress={() => setThemePref(th.key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: themePref === th.key }}
              variant="headline"
              tone={themePref === th.key ? 'accent' : 'secondary'}
              style={{ paddingVertical: t.spacing.s2, paddingHorizontal: t.spacing.s3 }}
            >
              {th.label}
            </Text>
          ))}
        </View>
      </Card>
      <SectionHeader title="Privacy" />
      <Card>
        <ListRow title="Hide amounts" subtitle="Shows ₹•••• everywhere" right={<Switch value={privacyMode} onValueChange={togglePrivacy} accessibilityLabel="Hide amounts" />} />
      </Card>
      <Text variant="footnote" tone="tertiary" style={{ textAlign: 'center' }}>
        {APP_NAME} · no accounts, no analytics, no ads
      </Text>
    </Screen>
  );
}

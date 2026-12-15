import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';

import { timeAgo } from '../core/format';
import { appCtx } from '../data/app-ctx';
import {
  QUICK_TAG_INTRO,
  QUICK_TAG_NOTES,
  quickTagSteps,
  SHORTCUT_NOTES,
  shortcutSteps,
} from '../features/relay/guide';
import { useData } from '../hooks/useData';
import { RelayError } from '../relay/client';
import { loadRelayState, pairRelay, relayHealth, syncRelay, unpairRelay, type RelayState } from '../relay/manager';
import { notifyDataChanged } from '../state/data-store';
import { showToast } from '../state/toast-store';
import { Banner, Button, Card, SectionHeader, Text, TextField } from '../ui/components';
import { StatusPill, type PillTone } from '../ui/components/StatusPill';
import { Icon, IconTile } from '../ui/icons';
import { safeLog } from '../security/privacy';
import { useTheme } from '../ui/theme';

/** A numbered step: badge, title, detail, and an optional copy button. */
function StepCard({
  badge,
  badgeIcon,
  title,
  detail,
  copy,
  onCopy,
  children,
}: {
  badge: string;
  /** Shown in place of the badge text, e.g. a check mark for the test step. */
  badgeIcon?: string;
  title: string;
  detail?: string;
  copy?: { label: string; value: string };
  onCopy?: (label: string, value: string) => void;
  children?: ReactNode;
}) {
  const t = useTheme();
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: `${t.colors.primary}26`,
          }}
        >
          {badgeIcon ? (
            <Icon name={badgeIcon} size={16} tone="accent" />
          ) : (
            <Text variant="subhead" style={{ color: t.colors.primary, fontWeight: '700' }}>
              {badge}
            </Text>
          )}
        </View>
        <View style={{ flex: 1, gap: t.spacing.s1 }}>
          <Text variant="headline" accessibilityLabel={badgeIcon ? title : `Step ${badge}: ${title}`}>
            {title}
          </Text>
          {detail ? (
            <Text variant="subhead" tone="secondary">
              {detail}
            </Text>
          ) : null}
        </View>
      </View>
      {children}
      {copy && onCopy ? (
        <Pressable
          onPress={() => onCopy(copy.label.replace('Copy ', ''), copy.value)}
          accessibilityRole="button"
          accessibilityLabel={copy.label}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: t.spacing.s2,
            minHeight: 44,
            borderRadius: t.radius.r2,
            backgroundColor: t.colors.surface2,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Icon name="copy-outline" size={18} tone="accent" />
          <Text variant="subhead" tone="accent">
            {copy.label}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

function NoteList({ icon, notes }: { icon: string; notes: readonly string[] }) {
  const t = useTheme();
  return (
    <Card style={{ gap: t.spacing.s3 }}>
      {notes.map((n) => (
        <View key={n} style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <Icon name={icon} size={16} tone="secondary" />
          <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
            {n}
          </Text>
        </View>
      ))}
    </Card>
  );
}

export default function AutoCapture() {
  const t = useTheme();
  const [state, setState] = useState<RelayState | null>(null);
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const { data: health, reload } = useData((ctx) => relayHealth(ctx), []);

  useEffect(() => {
    void loadRelayState().then(setState);
  }, []);

  const copy = useCallback(async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    showToast(`${label} copied`);
  }, []);

  const pair = async (replace = false) => {
    setBusy(true);
    setError(null);
    try {
      const s = await pairRelay(url, secret, undefined, { replace });
      setSecret('');
      setState(s);
      setShowToken(true);
      showToast('Paired with your relay');
    } catch (e) {
      if (e instanceof RelayError && e.kind === 'already_paired' && !replace) {
        Alert.alert(
          'Relay already paired',
          'Pair this phone instead? Messages still waiting on the relay for the old pairing are deleted, and your Shortcut needs the new token.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Pair this phone', style: 'destructive', onPress: () => void pair(true) },
          ],
        );
      } else {
        setError(e instanceof RelayError ? e.message : 'Could not pair. Check the address and the secret.');
      }
    } finally {
      setBusy(false);
    }
  };

  const sync = async () => {
    setBusy(true);
    try {
      const r = await syncRelay(appCtx());
      reload();
      if (r.received) notifyDataChanged();
      if (r.ok)
        showToast(r.received ? `${r.summary?.added ?? 0} added from ${r.received} messages` : 'No new messages');
      else Alert.alert(r.received ? 'Some messages need attention' : 'Sync failed', r.error ?? 'Try again.');
    } catch (e) {
      safeLog('sync failed', String(e));
      Alert.alert('Sync failed', 'Try again.');
    } finally {
      setBusy(false);
    }
  };

  const unpair = () =>
    Alert.alert(
      'Unpair this phone?',
      'Messages already in Paisa Book stay. To capture again you will pair with a new secret.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unpair',
          style: 'destructive',
          onPress: () =>
            void unpairRelay()
              .then(() => setState({ paired: false, url: null, ingestToken: null, pairedAt: null }))
              .catch((e: unknown) => {
                safeLog('unpair failed', String(e));
                Alert.alert(
                  'Could not unpair',
                  'Try again. If it keeps failing, delete the relay from your Cloudflare account.',
                );
                reload();
              }),
        },
      ],
    );

  if (!state) return null;

  if (!state.paired) {
    return (
      <ScrollView
        style={{ backgroundColor: t.colors.bg }}
        contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
      >
        <Card style={{ gap: t.spacing.s3 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
            <IconTile name="flash" size={40} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text variant="headline">How auto-capture works</Text>
              <StatusPill label="Not paired yet" tone="warning" icon="unlink" />
            </View>
          </View>
          <Text variant="subhead" tone="secondary">
            A Shortcut on this iPhone sends each bank SMS to your own free Cloudflare relay. The relay locks it with a
            key only this phone has, and Paisa Book picks it up and deletes it from the relay. OTPs never leave the
            phone.
          </Text>
        </Card>
        <StepCard
          badge="1"
          title="Set up the relay on your laptop"
          detail={
            'Follow "Paisa Book Relay" in README.md: create a free Cloudflare account, run the deploy commands, and note the address and pairing secret it prints.'
          }
        />
        <SectionHeader title="Pair this phone" />
        <TextField
          label="Relay address"
          value={url}
          onChangeText={setUrl}
          placeholder="https://paisa-book-relay.you.workers.dev"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <TextField
          label="Pairing secret"
          value={secret}
          onChangeText={setSecret}
          placeholder="From the deploy step"
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          error={error}
          hint="Used once and not stored on the phone."
        />
        <Button
          label="Pair"
          onPress={() => void pair()}
          loading={busy}
          disabled={!url.trim() || secret.trim().length < 16}
        />
      </ScrollView>
    );
  }

  const lastMsg = health?.lastMessage;
  const healthPill: { label: string; tone: PillTone; icon: string } = health?.lastError
    ? { label: 'Needs attention', tone: 'danger', icon: 'alert' }
    : lastMsg
      ? { label: 'Connected', tone: 'success', icon: 'checkmark' }
      : { label: 'Paired, waiting for a message', tone: 'accent', icon: 'time' };
  return (
    <ScrollView
      style={{ backgroundColor: t.colors.bg }}
      contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
    >
      {health?.lastError ? <Banner tone="danger" title="Relay problem" line={health.lastError} /> : null}
      <Card style={{ gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="pulse" color={health?.lastError ? t.colors.danger : t.colors.success} size={40} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="headline">Capture health</Text>
            <StatusPill {...healthPill} />
          </View>
        </View>
        <View style={{ gap: t.spacing.s1 }} accessible accessibilityLiveRegion="polite">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <Icon name="mail-unread-outline" size={16} tone="secondary" />
            <Text variant="subhead" tone="secondary">{`Last message received: ${timeAgo(lastMsg)}`}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <Icon name="refresh" size={16} tone="secondary" />
            <Text variant="subhead" tone="secondary">{`Last check: ${timeAgo(health?.lastSync)}`}</Text>
          </View>
        </View>
        <Text variant="footnote" tone="tertiary">
          {"Checks on open, when you come back to the app, and every minute while it's open."}
        </Text>
        <Button label="Check now" onPress={() => void sync()} loading={busy} />
      </Card>

      <SectionHeader title="Your ingest token" />
      <Card style={{ gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="key" size={36} />
          <Text variant="subhead" tone="secondary" style={{ flex: 1 }}>
            The Shortcut needs this. It can only add messages, never read them.
          </Text>
        </View>
        {showToken ? (
          <Text variant="footnote" selectable style={{ fontFamily: 'Menlo' }}>
            {state.ingestToken}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
          <View style={{ flex: 1 }}>
            <Button label={showToken ? 'Hide' : 'Show'} kind="secondary" onPress={() => setShowToken((v) => !v)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Copy token"
              kind="secondary"
              onPress={() => void copy('Token', `Bearer ${state.ingestToken}`)}
            />
          </View>
        </View>
      </Card>

      <SectionHeader title="Build the Shortcut" />
      {shortcutSteps(state.url!).map((s, i) => (
        <StepCard key={s.title} badge={String(i + 1)} title={s.title} detail={s.detail} copy={s.copy} onCopy={copy} />
      ))}
      <StepCard
        badge="Test"
        badgeIcon="checkmark"
        title="Test it"
        detail={
          'From another phone, text yourself "Rs.1 debited test". Wait a few seconds, then tap Check now. A ₹1 entry appears in review; delete it after.'
        }
      />
      <NoteList icon="information-circle-outline" notes={SHORTCUT_NOTES} />

      <SectionHeader title="Tag it as you pay (optional)" />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="pricetags" size={36} />
          <Text variant="headline" style={{ flex: 1 }}>
            Quick tag from the Shortcut
          </Text>
        </View>
        <Text variant="subhead" tone="secondary">
          {QUICK_TAG_INTRO}
        </Text>
        <Text variant="subhead" tone="secondary">
          Add these at the end of the same shortcut, after step 5.
        </Text>
      </Card>
      {quickTagSteps(state.url!).map((s, i) => (
        <StepCard
          key={s.title}
          badge={String.fromCharCode(65 + i)}
          title={s.title}
          detail={s.detail}
          copy={s.copy}
          onCopy={copy}
        />
      ))}
      <NoteList icon="information-circle-outline" notes={QUICK_TAG_NOTES} />
      <Button label="Unpair this phone" kind="destructive" onPress={unpair} />
    </ScrollView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';

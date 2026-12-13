import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';

import { timeAgo } from '../core/format';
import { splitMessages } from '../core/ingest/pipeline';
import { appCtx } from '../data/app-ctx';
import { dismissInbox, listInbox } from '../data/repos/inbox';
import { ingestMessages, retryInboxMessage, type IngestSummary } from '../data/services/ingest';
import { useData } from '../hooks/useData';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { Button, Card, EmptyState, SectionHeader, Text } from '../ui/components';
import { Icon, IconTile } from '../ui/icons';
import { useTheme } from '../ui/theme';

function summaryLine(s: IngestSummary): string {
  const parts = [`${s.added} added`];
  if (s.merged) parts.push(`${s.merged} merged`);
  if (s.needsReview) parts.push(`${s.needsReview} to check`);
  if (s.duplicates) parts.push(`${s.duplicates} already had`);
  if (s.ignored) parts.push(`${s.ignored} skipped (OTP, offers, reminders)`);
  if (s.unrecognised) parts.push(`${s.unrecognised} not understood`);
  if (s.errors) parts.push(`${s.errors} failed`);
  if (s.tagsUnattached)
    parts.push(
      `${s.tagsUnattached} Shortcut ${s.tagsUnattached === 1 ? 'answer' : 'answers'} had no entry to attach to`,
    );
  return parts.join(' · ');
}

export default function Inbox() {
  const t = useTheme();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<IngestSummary | null>(null);
  const { data: unrecognised } = useData((ctx) => listInbox(ctx, 'unrecognised', 50), []);
  const { data: failed } = useData((ctx) => listInbox(ctx, 'error', 50), []);

  // Retries with the message's own source and Shortcut answers, so a relayed SMS still gets its Quick tag.
  const retry = async (inboxId: string) => {
    setBusy(true);
    try {
      const s = await retryInboxMessage(appCtx(), inboxId);
      if (!s) {
        notifyDataChanged();
        Alert.alert('Nothing to retry', 'This message is no longer kept. You can add it by hand instead.');
        return;
      }
      setResult(s);
      notifyDataChanged();
      if (s.errors) Alert.alert('Still failing', 'This message could not be added. You can add it by hand instead.');
    } catch (e) {
      safeLog('retry failed', String(e));
      Alert.alert('Still failing', 'Try again later, or add it by hand.');
    } finally {
      setBusy(false);
    }
  };

  const dismiss = (id: string) =>
    dismissInbox(appCtx(), id)
      .then(notifyDataChanged)
      .catch((e: unknown) => {
        safeLog('dismiss failed', String(e));
        Alert.alert('Could not dismiss', 'Try again.');
      });

  const run = async (raw: string, source: 'paste' | 'file') => {
    const messages = splitMessages(raw);
    if (!messages.length) {
      Alert.alert('Nothing to add', 'Paste one or more bank messages. Separate them with a blank line.');
      return;
    }
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const s = await ingestMessages(
        appCtx(),
        messages.map((m) => ({ text: m, receivedAt: now, source })),
      );
      setResult(s);
      setText('');
      notifyDataChanged();
    } catch (e) {
      safeLog('paste ingest failed', String(e));
      Alert.alert('Could not read these', 'Nothing was saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/plain', 'text/*'], copyToCacheDirectory: true });
    if (res.canceled || !res.assets[0]) return;
    try {
      const f = new File(res.assets[0].uri);
      const content = await f.text();
      f.delete();
      await run(content, 'file');
    } catch (e) {
      safeLog('file read failed', String(e));
      Alert.alert('Could not open the file', 'Use a plain .txt file with one message per paragraph.');
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: t.colors.bg }}
      contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
        <IconTile name="clipboard" size={40} />
        <Text tone="secondary" style={{ flex: 1 }}>
          Copy bank SMS from Messages and paste them here. Several at once is fine: leave a blank line between them.
          OTPs are skipped and never saved.
        </Text>
      </View>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        placeholder={'Rs.450.00 debited from A/c XX0042 on 06-12-26 to Swiggy…\n\nRs.1,499 debited via NACH…'}
        placeholderTextColor={t.colors.text3}
        accessibilityLabel="Paste bank messages"
        style={[
          t.type.callout,
          {
            minHeight: 180,
            color: t.colors.text,
            backgroundColor: t.colors.surface2,
            borderRadius: t.radius.r3,
            borderWidth: 1,
            borderColor: t.colors.border,
            padding: t.spacing.s3,
            textAlignVertical: 'top',
          },
        ]}
      />
      <Button
        label="Add these messages"
        onPress={() => void run(text, 'paste')}
        loading={busy}
        disabled={!text.trim()}
      />
      <Button label="Import a text file" kind="secondary" onPress={() => void pickFile()} />
      <Text variant="footnote" tone="tertiary" style={{ textAlign: 'center' }}>
        A plain .txt file with one message per paragraph.
      </Text>

      {result ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <Icon
              name={result.added ? 'checkmark-circle' : 'information-circle'}
              size={20}
              tone={result.added ? 'success' : 'secondary'}
            />
            <Text variant="headline" accessibilityLiveRegion="polite" style={{ flex: 1 }}>
              {result.added ? `Added ${result.added} ${result.added === 1 ? 'entry' : 'entries'}` : 'Nothing new added'}
            </Text>
          </View>
          <Text variant="subhead" tone="secondary">
            {summaryLine(result)}
          </Text>
          {result.needsReview ? (
            <Button label="Check them now" kind="secondary" onPress={() => router.push('/review')} />
          ) : null}
        </Card>
      ) : null}

      {failed && failed.length ? (
        <>
          <SectionHeader title="Failed to add" />
          {failed.map((m) => (
            <Card key={m.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
                <Icon name="alert-circle" size={16} tone="danger" />
                <Text variant="footnote" tone="tertiary">
                  {`${timeAgo(m.receivedAt)}${m.sender ? ` · ${m.sender}` : ''}`}
                </Text>
              </View>
              <Text variant="subhead" selectable numberOfLines={6}>
                {m.text ?? '(text not kept)'}
              </Text>
              <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
                <View style={{ flex: 1 }}>
                  {m.text ? (
                    <Button label="Try again" kind="secondary" loading={busy} onPress={() => void retry(m.id)} />
                  ) : (
                    <Button label="Add by hand" kind="secondary" onPress={() => router.push('/txn/new')} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Button label="Dismiss" kind="ghost" onPress={() => void dismiss(m.id)} />
                </View>
              </View>
            </Card>
          ))}
        </>
      ) : null}

      <SectionHeader title="Not understood" />
      {unrecognised && unrecognised.length ? (
        unrecognised.map((m) => (
          <Card key={m.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
              <Icon name="help-circle" size={16} tone="warning" />
              <Text variant="footnote" tone="tertiary">
                {`${timeAgo(m.receivedAt)}${m.sender ? ` · ${m.sender}` : ''}`}
              </Text>
            </View>
            <Text variant="subhead" selectable numberOfLines={6}>
              {m.text ?? '(text removed)'}
            </Text>
            <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
              <View style={{ flex: 1 }}>
                <Button label="Add by hand" kind="secondary" onPress={() => router.push('/txn/new')} />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Dismiss" kind="ghost" onPress={() => void dismiss(m.id)} />
              </View>
            </View>
          </Card>
        ))
      ) : (
        <EmptyState icon="sparkles" title="Every message understood" />
      )}
    </ScrollView>
  );
}

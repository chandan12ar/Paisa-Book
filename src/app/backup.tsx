import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { utf8ToBytes } from '@noble/hashes/utils.js';

import { BackupError, openBackup, passphraseStrength, sealBackup } from '../core/backup/crypto';
import { snapshotCounts, validateSnapshot, type Snapshot } from '../core/backup/format';
import { formatDate, todayIST } from '../core/dates';
import { appCtx } from '../data/app-ctx';
import { getJson, setJson, SETTING_KEYS } from '../data/repos/settings';
import { applySnapshot, exportSnapshot, snapshotKeys } from '../data/services/backup';
import { useData } from '../hooks/useData';
import { pauseRelaySync, resumeRelaySync } from '../relay/manager';
import { cachedKeys, replaceKeys } from '../security/keys';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { showToast } from '../state/toast-store';
import { Banner, Button, Card, ProgressBar, Screen, SectionHeader, Text, TextField } from '../ui/components';
import { IconTile } from '../ui/icons';
import { useTheme } from '../ui/theme';

function removeQuietly(f: File) {
  try {
    if (f.exists) f.delete();
  } catch {
    /* already gone */
  }
}

/** Encrypted backup and restore (CLAUDE.md §13, Phase 4). Nothing leaves the phone unless you share the file. */
export default function Backup() {
  const t = useTheme();
  const { data: last } = useData((ctx) => getJson<string | null>(ctx.db, SETTING_KEYS.lastBackupAt, null), []);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [restoreText, setRestoreText] = useState<string | null>(null);
  const [restorePass, setRestorePass] = useState('');
  const [preview, setPreview] = useState<Snapshot | null>(null);
  const [error, setError] = useState<string | undefined>();
  const strength = passphraseStrength(pass);
  const mismatch = pass2.length > 0 && pass !== pass2;

  const make = async () => {
    if (strength.score < 2 || pass !== pass2) return;
    setProgress(0);
    let file: File | null = null;
    try {
      const snap = await exportSnapshot(appCtx());
      const sealed = await sealBackup(utf8ToBytes(JSON.stringify(snap)), pass, { onProgress: (p) => setProgress(p) });
      file = new File(Paths.cache, `paisa-book-${todayIST()}.paisabook`);
      removeQuietly(file);
      file.create();
      file.write(sealed);
      await Sharing.shareAsync(file.uri, {
        dialogTitle: 'Save your Paisa Book backup',
        UTI: 'public.data',
        mimeType: 'application/octet-stream',
      });
      setPass('');
      setPass2('');
      // The share sheet doesn't say whether the file was saved, so ask before counting it as a backup.
      Alert.alert(
        'Did you save the file?',
        'Only a saved file counts as a backup. Keep the passphrase somewhere safe: without it the file cannot be opened.',
        [
          { text: 'Not yet', style: 'cancel' },
          {
            text: 'Yes, saved',
            onPress: () =>
              void setJson(appCtx().db, SETTING_KEYS.lastBackupAt, new Date().toISOString())
                .then(() => {
                  notifyDataChanged();
                  showToast('Backup recorded');
                })
                .catch((e: unknown) => safeLog('lastBackupAt failed', String(e))),
          },
        ],
      );
    } catch (e) {
      safeLog('backup failed', String(e));
      Alert.alert('Backup did not finish', 'Nothing was changed. Try again.');
    } finally {
      if (file) removeQuietly(file);
      setProgress(null);
    }
  };

  const pick = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (res.canceled || !res.assets[0]) return;
      const f = new File(res.assets[0].uri);
      const text = await f.text();
      removeQuietly(f);
      setRestoreText(text);
      setPreview(null);
      setError(undefined);
    } catch (e) {
      safeLog('backup pick failed', String(e));
      Alert.alert('Could not read the file', 'Pick a .paisabook file you saved earlier.');
    }
  };

  const unlock = async () => {
    if (!restoreText) return;
    setProgress(0);
    setError(undefined);
    try {
      const bytes = await openBackup(restoreText, restorePass, (p) => setProgress(p));
      setPreview(validateSnapshot(JSON.parse(new TextDecoder().decode(bytes))));
    } catch (e) {
      if (e instanceof BackupError) {
        setError(
          e.code === 'wrong_passphrase'
            ? 'Wrong passphrase, or the file was changed.'
            : e.code === 'unsupported'
              ? 'This backup is from a newer version of Paisa Book.'
              : 'This is not a Paisa Book backup.',
        );
      } else {
        safeLog('backup open failed', String(e));
        setError('This backup could not be read.');
      }
    } finally {
      setProgress(null);
    }
  };

  const restore = () => {
    if (!preview) return;
    Alert.alert(
      'Replace everything on this phone?',
      'All entries, EMIs and settings here are replaced by the backup. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Replace',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              // Order matters: stop relay syncs (they would write with the old keys), store the backup's keys,
              // then swap the rows. If the swap fails the old keys go back, so this phone's data stays readable.
              const oldKeys = cachedKeys();
              let keysTouched = false;
              try {
                await pauseRelaySync();
                const keys = snapshotKeys(preview);
                keysTouched = true;
                await replaceKeys(keys);
                await applySnapshot(appCtx(), preview);
                setPreview(null);
                setRestoreText(null);
                setRestorePass('');
                notifyDataChanged();
                showToast('Restored from backup');
              } catch (e) {
                safeLog('restore failed', String(e));
                let unchanged = true;
                if (keysTouched) {
                  try {
                    await replaceKeys(oldKeys);
                  } catch (e2) {
                    safeLog('key rollback failed', String(e2));
                    unchanged = false;
                  }
                }
                Alert.alert(
                  'Restore stopped',
                  unchanged
                    ? 'Your data was not changed.'
                    : 'Paisa Book could not put its keys back. Close and reopen the app, then restore the backup again.',
                );
              } finally {
                resumeRelaySync();
              }
            })(),
        },
      ],
    );
  };

  const counts = preview ? snapshotCounts(preview) : null;
  const busy = progress !== null;

  return (
    <Screen>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile
            name={last ? 'cloud-done' : 'cloud-offline'}
            color={last ? t.colors.success : t.colors.warning}
            size={40}
          />
          <Text variant="headline" style={{ flex: 1 }}>
            {last
              ? `Last backup ${new Date(last).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}`
              : 'No backup yet'}
          </Text>
        </View>
        <Text variant="footnote" tone="secondary">
          Your data lives only on this phone, inside Expo Go. If Expo Go is deleted, so is your data. A weekly backup
          saved to Files keeps it safe.
        </Text>
      </Card>

      <SectionHeader title="Make a backup" />
      <Card>
        <TextField
          label="Passphrase"
          value={pass}
          onChangeText={setPass}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          hint={pass ? strength.label : 'A few random words work well. It is never stored.'}
        />
        {pass ? (
          <ProgressBar
            value={strength.score / 4}
            color={strength.score >= 3 ? t.colors.success : strength.score >= 2 ? t.colors.warning : t.colors.danger}
            label={`Passphrase strength: ${strength.label}`}
          />
        ) : null}
        <TextField
          label="Type it again"
          value={pass2}
          onChangeText={setPass2}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          error={mismatch ? 'The two do not match.' : undefined}
        />
        {pass && strength.score < 2 ? (
          <Text variant="footnote" tone="secondary">
            Make backup turns on once the passphrase is strong enough. Try four random words.
          </Text>
        ) : null}
        <Button
          label="Make backup"
          onPress={() => void make()}
          disabled={strength.score < 2 || pass !== pass2 || busy}
          loading={busy && !restoreText}
        />
      </Card>

      <SectionHeader title="Restore" />
      <Card>
        {!restoreText ? (
          <Button label="Choose a .paisabook file" kind="secondary" onPress={() => void pick()} disabled={busy} />
        ) : !preview ? (
          <>
            <TextField
              label="Backup passphrase"
              value={restorePass}
              onChangeText={setRestorePass}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              error={error}
            />
            <Button label="Open backup" onPress={() => void unlock()} disabled={!restorePass || busy} loading={busy} />
            <Button
              label="Choose another file"
              kind="ghost"
              onPress={() => {
                setRestoreText(null);
                setError(undefined);
              }}
            />
          </>
        ) : (
          <View style={{ gap: t.spacing.s3 }}>
            <Banner
              tone="warn"
              title="This replaces everything here"
              line={`${counts!.transactions} entries${counts!.from ? ` from ${formatDate(counts!.from)} to ${formatDate(counts!.to!)}` : ''}, ${counts!.accounts} accounts, ${counts!.obligations} EMIs and bills. Backup made ${formatDate(preview.createdAt.slice(0, 10))}.`}
            />
            <Button label="Replace with this backup" kind="destructive" onPress={restore} />
            <Button
              label="Cancel"
              kind="ghost"
              onPress={() => {
                setPreview(null);
                setRestoreText(null);
                setRestorePass('');
              }}
            />
          </View>
        )}
        {busy ? (
          <ProgressBar value={progress ?? 0} label="Working on the encryption, this takes a few seconds" />
        ) : null}
      </Card>
    </Screen>
  );
}

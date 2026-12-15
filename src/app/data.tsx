import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { saveFile } from '../features/files/file-io';
import { txnsToCsv } from '../core/export/csv';
import { todayIST } from '../core/dates';
import { appCtx } from '../data/app-ctx';
import { listAccounts } from '../data/repos/accounts';
import { listCategories } from '../data/repos/categories';
import { listTxns } from '../data/repos/transactions';
import { clearEntries, wipeAllData } from '../data/services/wipe';
import { pauseRelaySync, resumeRelaySync, unpairRelay } from '../relay/manager';
import { randomBytes } from '../core/ids';
import { replaceKeys } from '../security/keys';
import { authenticate } from '../security/lock';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { showToast } from '../state/toast-store';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';
import { IconTile } from '../ui/icons';
import { useTheme } from '../ui/theme';

/** Data (CLAUDE.md §11 Settings → Data): backup, import, export CSV, delete everything. */
export default function DataScreen() {
  const t = useTheme();
  const [busy, setBusy] = useState(false);

  const exportCsv = () =>
    Alert.alert(
      'Export as a spreadsheet?',
      'The CSV file is not encrypted. Anyone who gets it can read your entries. Use Backup for a safe copy.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Export',
          onPress: () =>
            void (async () => {
              setBusy(true);
              try {
                const ctx = appCtx();
                const [txns, cats, accounts] = await Promise.all([
                  listTxns(ctx),
                  listCategories(ctx.db, { includeHidden: true }),
                  listAccounts(ctx, { includeArchived: true }),
                ]);
                const catName = new Map(cats.map((c) => [c.id, c.name]));
                const accName = new Map(accounts.map((a) => [a.id, a.label]));
                const csv = txnsToCsv(
                  txns.map((x) => ({
                    date: x.date,
                    time: x.time,
                    direction: x.direction,
                    amount: x.amount,
                    kind: x.kind,
                    payee: x.merchantName,
                    category: x.categoryId ? (catName.get(x.categoryId) ?? null) : null,
                    forWhom: x.forWhom,
                    account: x.accountId ? (accName.get(x.accountId) ?? null) : null,
                    method: x.payMethod,
                    note: x.note,
                    tags: x.tags,
                  })),
                );
                await saveFile({
                  name: `paisa-book-${todayIST()}.csv`,
                  data: csv,
                  mimeType: 'text/csv',
                  uti: 'public.comma-separated-values-text',
                  dialogTitle: 'Export entries',
                });
              } catch (e) {
                safeLog('csv export', String(e));
                Alert.alert('Export did not finish', 'Try again.');
              } finally {
                setBusy(false);
              }
            })(),
        },
      ],
    );

  const startFresh = () =>
    Alert.alert(
      'Start fresh?',
      'Every entry and pasted or captured message is removed. Your accounts, categories, EMIs and bills, lent or borrowed, goals, settings and auto-capture stay as they are. Export or back up first if you want a copy. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear entries',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              if (!(await authenticate())) return;
              setBusy(true);
              try {
                await pauseRelaySync();
                const res = await clearEntries(appCtx());
                notifyDataChanged();
                showToast(res.entries === 1 ? '1 entry cleared' : `${res.entries} entries cleared`);
                router.replace('/');
              } catch (e) {
                safeLog('start fresh failed', String(e));
                Alert.alert('Nothing was cleared', 'Try again.');
              } finally {
                resumeRelaySync();
                setBusy(false);
              }
            })(),
        },
      ],
    );

  const wipe = () =>
    Alert.alert(
      'Delete all data?',
      'Every entry, account, EMI, goal and setting on this phone is erased, and auto-capture is unpaired. Make a backup first if you might want it back. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete everything',
          style: 'destructive',
          onPress: () =>
            void (async () => {
              if (!(await authenticate())) return;
              setBusy(true);
              try {
                await pauseRelaySync();
                await wipeAllData(appCtx());
              } catch (e) {
                safeLog('wipe failed', String(e));
                Alert.alert('Delete stopped', 'Nothing was deleted. Try again.');
                resumeRelaySync();
                setBusy(false);
                return;
              }
              // Data is gone. New keys make any leftover encrypted bytes unreadable.
              const problems: string[] = [];
              try {
                await replaceKeys({ dataKey: randomBytes(32), indexKey: randomBytes(32) });
              } catch (e) {
                safeLog('key rotation failed', String(e));
                problems.push('new encryption keys could not be made (data is still deleted)');
              }
              try {
                await unpairRelay();
              } catch (e) {
                safeLog('unpair during wipe', String(e));
                problems.push('auto-capture is still paired: unpair it in Auto-capture');
              }
              resumeRelaySync();
              setBusy(false);
              notifyDataChanged();
              if (problems.length) Alert.alert('All data deleted', `One thing needs a look: ${problems.join('; ')}.`);
              else showToast('All data deleted');
              router.replace('/');
            })(),
        },
      ],
    );

  return (
    <Screen>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="shield-checkmark" color={t.colors.success} size={40} />
          <Text variant="headline" style={{ flex: 1 }}>
            Everything stays on this phone
          </Text>
        </View>
        <Text variant="footnote" tone="secondary">
          No account, no analytics, no ads. Names, notes and bank messages are encrypted on the phone. The only thing
          that talks to the internet is your own auto-capture relay.
        </Text>
      </Card>
      <SectionHeader title="Copies" />
      <Card style={{ gap: 0, paddingVertical: t.spacing.s1 }}>
        <ListRow
          title="Backup and restore"
          subtitle="Encrypted, with your passphrase"
          icon="archive"
          chevron
          onPress={() => router.push('/backup')}
        />
        <ListRow
          title="Import old data"
          subtitle="From your v15 tracker"
          icon="cloud-download"
          chevron
          onPress={() => router.push('/import')}
        />
        <ListRow
          title="Export as CSV"
          subtitle="For a spreadsheet; not encrypted"
          icon="document-text"
          iconColor={t.colors.warning}
          onPress={busy ? undefined : exportCsv}
        />
      </Card>
      <SectionHeader title="Danger zone" />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="refresh" color={t.colors.warning} size={36} />
          <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
            Start fresh: clears every entry but keeps your accounts, categories, EMIs and settings. Handy after a month
            of testing.
          </Text>
        </View>
        <Button label="Start fresh" kind="secondary" onPress={startFresh} loading={busy} />
      </Card>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <IconTile name="trash" color={t.colors.danger} size={36} />
          <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
            Removes every entry, EMI, account and setting from this phone. Make a backup first.
          </Text>
        </View>
        <Button label="Delete all data" kind="destructive" onPress={wipe} loading={busy} />
      </Card>
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';

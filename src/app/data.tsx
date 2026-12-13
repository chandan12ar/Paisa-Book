import { router } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useState } from 'react';
import { Alert } from 'react-native';

import { txnsToCsv } from '../core/export/csv';
import { todayIST } from '../core/dates';
import { appCtx } from '../data/app-ctx';
import { listAccounts } from '../data/repos/accounts';
import { listCategories } from '../data/repos/categories';
import { listTxns } from '../data/repos/transactions';
import { wipeAllData } from '../data/services/wipe';
import { unpairRelay } from '../relay/manager';
import { authenticate } from '../security/lock';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { showToast } from '../state/toast-store';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';

/** Data (CLAUDE.md §11 Settings → Data): backup, import, export CSV, delete everything. */
export default function DataScreen() {
  const [busy, setBusy] = useState(false);

  const exportCsv = () =>
    Alert.alert('Export as a spreadsheet?', 'The CSV file is not encrypted. Anyone who gets it can read your entries. Use Backup for a safe copy.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Export',
        onPress: () =>
          void (async () => {
            setBusy(true);
            const file = new File(Paths.cache, `kharcha-${todayIST()}.csv`);
            try {
              const ctx = appCtx();
              const [txns, cats, accounts] = await Promise.all([listTxns(ctx), listCategories(ctx.db, { includeHidden: true }), listAccounts(ctx, { includeArchived: true })]);
              const catName = new Map(cats.map((c) => [c.id, c.name]));
              const accName = new Map(accounts.map((a) => [a.id, a.label]));
              const csv = txnsToCsv(
                txns.map((x) => ({ date: x.date, time: x.time, direction: x.direction, amount: x.amount, kind: x.kind, payee: x.merchantName, category: x.categoryId ? (catName.get(x.categoryId) ?? null) : null, account: x.accountId ? (accName.get(x.accountId) ?? null) : null, method: x.payMethod, note: x.note, tags: x.tags })),
              );
              if (file.exists) file.delete();
              file.create();
              file.write(csv);
              await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text', dialogTitle: 'Export entries' });
            } catch (e) {
              safeLog('csv export', String(e));
              Alert.alert('Export did not finish', 'Try again.');
            } finally {
              try {
                if (file.exists) file.delete();
              } catch {
                /* already gone */
              }
              setBusy(false);
            }
          })(),
      },
    ]);

  const wipe = () =>
    Alert.alert('Delete all data?', 'Every entry, account, EMI, goal and setting on this phone is erased, and auto-capture is unpaired. Make a backup first if you might want it back. This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete everything',
        style: 'destructive',
        onPress: () =>
          void (async () => {
            if (!(await authenticate())) return;
            setBusy(true);
            try {
              await wipeAllData(appCtx());
              await unpairRelay().catch((e: unknown) => safeLog('unpair during wipe', String(e)));
              notifyDataChanged();
              showToast('All data deleted');
              router.replace('/');
            } catch (e) {
              safeLog('wipe failed', String(e));
              Alert.alert('Delete stopped', 'Nothing was deleted. Try again.');
            } finally {
              setBusy(false);
            }
          })(),
      },
    ]);

  return (
    <Screen title="Data and privacy">
      <Card>
        <Text variant="headline">Everything stays on this phone</Text>
        <Text variant="footnote" tone="secondary">
          No account, no analytics, no ads. Names, notes and bank messages are encrypted on the phone. The only thing that talks to the internet is your own auto-capture relay.
        </Text>
      </Card>
      <SectionHeader title="Copies" />
      <Card>
        <ListRow title="Backup and restore" subtitle="Encrypted, with your passphrase" onPress={() => router.push('/backup')} />
        <ListRow title="Import old data" subtitle="From your v15 tracker" onPress={() => router.push('/import')} />
        <ListRow title="Export as CSV" subtitle="For a spreadsheet; not encrypted" onPress={busy ? undefined : exportCsv} />
      </Card>
      <SectionHeader title="Danger zone" />
      <Button label="Delete all data" kind="destructive" onPress={wipe} loading={busy} />
    </Screen>
  );
}

import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import { formatDate } from '../core/dates';
import { planLegacyImport, type ImportPlan } from '../core/import/legacy-v15';
import { formatINR } from '../core/money';
import { appCtx } from '../data/app-ctx';
import { commitLegacyImport, type ImportResult } from '../data/services/legacy-import';
import { safeLog } from '../security/privacy';
import { notifyDataChanged } from '../state/data-store';
import { Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';
import { IconTile } from '../ui/icons';
import { useTheme } from '../ui/theme';

/** One-time import of the old manual app's v15 backup (CLAUDE.md §15). Preview first, then commit. */
export default function ImportScreen() {
  const t = useTheme();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ImportResult | null>(null);

  const pick = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/json', 'text/plain'],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets[0]) return;
      const file = new File(res.assets[0].uri);
      let text: string;
      try {
        text = await file.text();
      } finally {
        // The picked copy lives in our cache; remove it even if it can't be read, so a plaintext export isn't left behind.
        try {
          file.delete();
        } catch {
          /* cache copy already gone */
        }
      }
      const json: unknown = JSON.parse(text);
      const p = planLegacyImport(json);
      if (!p.txns.length && !p.lends.length && !p.goals.length) {
        Alert.alert('Nothing to import', "This file doesn't look like a backup from your old expense tracker.");
        return;
      }
      setPlan(p);
      setDone(null);
    } catch (e) {
      safeLog('legacy import read failed', String(e));
      Alert.alert('Could not read the file', 'Pick the .json backup you exported from your old app.');
    }
  };

  const commit = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      const r = await commitLegacyImport(appCtx(), plan);
      setDone(r);
      notifyDataChanged();
    } catch (e) {
      safeLog('legacy import commit failed', String(e));
      Alert.alert('Import stopped', 'Nothing was saved. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const years = plan
    ? Object.keys({ ...plan.stats.spendByYear, ...plan.stats.incomeByYear })
        .sort()
        .reverse()
    : [];

  return (
    <Screen>
      {!plan ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
            <IconTile name="cloud-download" size={40} />
            <Text variant="headline" style={{ flex: 1 }}>
              Bring in your old tracker
            </Text>
          </View>
          <Text tone="secondary">
            {
              "In your old app, open Settings and export a backup. Save it to Files, then pick it here. You'll see what comes in before anything is saved, and importing twice never doubles anything."
            }
          </Text>
          <Button label="Choose backup file" onPress={pick} />
        </Card>
      ) : (
        <>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
              <IconTile
                name={done ? 'checkmark-done-circle' : 'document-text'}
                color={done ? t.colors.success : t.colors.primary}
                size={40}
              />
              <Text variant="headline" style={{ flex: 1 }}>
                {done ? 'Imported' : 'Ready to import'}
              </Text>
            </View>
            {plan.stats.from && plan.stats.to ? (
              <Text tone="secondary">
                {formatDate(plan.stats.from)} to {formatDate(plan.stats.to)}
              </Text>
            ) : null}
            <ListRow title="Expenses and income" icon="swap-vertical" right={<Text>{plan.txns.length}</Text>} />
            <ListRow title="Lent and borrowed" icon="people" right={<Text>{plan.lends.length}</Text>} />
            <ListRow title="Savings goals" right={<Text>{plan.goals.length}</Text>} />
            <ListRow title="Bills and rent" right={<Text>{plan.obligations.length}</Text>} />
            <ListRow title="Budgets" right={<Text>{plan.budgets.length}</Text>} />
            {plan.skipped ? (
              <Text
                variant="footnote"
                tone="warning"
              >{`${plan.skipped} rows were unreadable and will be skipped.`}</Text>
            ) : null}
          </Card>
          {years.length ? (
            <>
              <SectionHeader title="Totals by year" />
              <Card>
                {years.map((y) => (
                  <ListRow
                    key={y}
                    title={y}
                    subtitle={`Income ${formatINR(plan.stats.incomeByYear[y] ?? 0)}`}
                    right={<Text>{`Spent ${formatINR(plan.stats.spendByYear[y] ?? 0)}`}</Text>}
                  />
                ))}
                <Text variant="footnote" tone="tertiary">
                  {"These should match your old app. If they don't, don't import yet."}
                </Text>
              </Card>
            </>
          ) : null}
          {done ? (
            <Card>
              <Text>{`${done.txns} added${done.skippedExisting ? `, ${done.skippedExisting} were already here` : ''}${done.categoriesCreated ? `, ${done.categoriesCreated} of your own categories created` : ''}.`}</Text>
              <Text variant="footnote" tone="secondary">
                You can delete the backup file from Files now.
              </Text>
              <Button label="Done" onPress={() => router.back()} />
            </Card>
          ) : (
            <View style={{ gap: t.spacing.s2 }}>
              <Button label="Import" loading={busy} onPress={commit} />
              <Button label="Choose a different file" kind="secondary" onPress={pick} />
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { formatINR, parseAmountToPaise } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { getTxn, splitTxn } from '../../data/repos/transactions';
import { withTransaction } from '../../data/tx';
import { CategoryGrid } from '../../features/txn/CategoryGrid';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { Amount, Button, Card, Text, TextField } from '../../ui/components';
import { Icon, IconTile } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

interface Part {
  amountText: string;
  categoryId: string | null;
}

export default function Split() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: txn } = useData((ctx) => getTxn(ctx, id), [id]);
  const cats = useCategories();
  const [parts, setParts] = useState<Part[]>([
    { amountText: '', categoryId: null },
    { amountText: '', categoryId: null },
  ]);
  if (!txn) return null;
  const amounts = parts.map((p) => parseAmountToPaise(p.amountText) ?? 0);
  const left = txn.amount - amounts.reduce((a, b) => a + b, 0);
  const ok = left === 0 && amounts.every((a) => a > 0) && parts.every((p) => p.categoryId);
  const update = (i: number, patch: Partial<Part>) =>
    setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const save = async () => {
    try {
      const ctx = appCtx();
      await withTransaction(ctx, () =>
        splitTxn(
          ctx,
          txn.id,
          parts.map((p, i) => ({ amount: amounts[i]!, categoryId: p.categoryId })),
        ),
      );
      notifyDataChanged();
      showToast(`Split into ${parts.length} parts`);
      router.back();
    } catch (e) {
      Alert.alert('Could not split', e instanceof Error ? e.message : 'Try again.');
    }
  };

  return (
    <ScrollView
      style={{ backgroundColor: t.colors.bg }}
      contentContainerStyle={{ padding: t.spacing.s4, gap: t.spacing.s4, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <Card>
        <Text variant="subhead" tone="secondary">
          Total to split
        </Text>
        <Amount paise={txn.amount} variant="title1" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
          <Icon
            name={left === 0 ? 'checkmark-circle' : 'alert-circle'}
            size={18}
            tone={left === 0 ? 'success' : 'warning'}
          />
          <Text variant="subhead" tone={left === 0 ? 'success' : 'warning'} accessibilityLiveRegion="polite">
            {left === 0
              ? 'Parts add up'
              : left > 0
                ? `${formatINR(left)} still to assign`
                : `${formatINR(-left)} too much`}
          </Text>
        </View>
      </Card>
      {parts.map((p, i) => (
        <Card key={i}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <IconTile name="git-branch-outline" size={28} />
            <Text variant="headline">{`Part ${i + 1}`}</Text>
          </View>
          <TextField
            label="Amount"
            value={p.amountText}
            onChangeText={(v) => update(i, { amountText: v })}
            keyboardType="decimal-pad"
            placeholder="0"
          />
          <CategoryGrid categories={cats.list} value={p.categoryId} onChange={(c) => update(i, { categoryId: c })} />
          {parts.length > 2 ? (
            <Button label="Remove part" kind="ghost" onPress={() => setParts((ps) => ps.filter((_, j) => j !== i))} />
          ) : null}
        </Card>
      ))}
      <View style={{ gap: t.spacing.s2 }}>
        <Button
          label="Add another part"
          kind="secondary"
          onPress={() =>
            setParts((ps) => [...ps, { amountText: left > 0 ? (left / 100).toFixed(2) : '', categoryId: null }])
          }
        />
        <Button label="Save split" onPress={() => void save()} disabled={!ok} />
      </View>
    </ScrollView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';

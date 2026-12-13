import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dayLabel } from '../../core/format';
import { parseQuery } from '../../core/search/query';
import { listTxns } from '../../data/repos/transactions';
import { buildSections, type ActivityFilter, type ActivityItem } from '../../features/activity/buildSections';
import { TxnRow } from '../../features/txn/TxnRow';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { Amount, Chip, EmptyState, Fab, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const FILTERS: { value: ActivityFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'review', label: 'To review' },
  { value: 'spend', label: 'Spending' },
  { value: 'income', label: 'Income' },
  { value: 'emi', label: 'EMIs' },
  { value: 'transfers', label: 'Transfers' },
];

export default function Activity() {
  const t = useTheme();
  const params = useLocalSearchParams<{ filter?: ActivityFilter }>();
  const [filter, setFilter] = useState<ActivityFilter>(params.filter ?? 'all');
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const { data, loading, reload } = useData((ctx) => listTxns(ctx), []);
  const cats = useCategories(true);
  const accounts = useAccounts(true);

  const items = useMemo(
    () =>
      buildSections(data ?? [], filter, parseQuery(deferred), {
        categoryName: (id) => (id ? (cats.byId.get(id)?.name ?? '') : ''),
        accountLabel: (id) => (id ? (accounts.byId.get(id)?.label ?? '') : ''),
      }),
    [data, filter, deferred, cats.byId, accounts.byId],
  );

  const open = useCallback((id: string) => router.push({ pathname: '/txn/[id]', params: { id } }), []);

  const renderItem = useCallback(
    ({ item }: { item: ActivityItem }) => {
      if (item.type === 'header') {
        return (
          <View
            accessibilityRole="header"
            style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: t.spacing.s4, paddingTop: t.spacing.s4, paddingBottom: t.spacing.s1, backgroundColor: t.colors.bg }}
          >
            <Text variant="footnote" tone="secondary" style={{ fontWeight: '600' }}>
              {dayLabel(item.date)}
            </Text>
            {item.spent > 0 ? (
              <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                <Text variant="footnote" tone="tertiary">
                  Spent
                </Text>
                <Amount paise={item.spent} variant="footnote" />
              </View>
            ) : null}
          </View>
        );
      }
      return <TxnRow txn={item.txn} category={item.txn.categoryId ? cats.byId.get(item.txn.categoryId) : null} account={item.txn.accountId ? accounts.byId.get(item.txn.accountId) : null} onPress={open} />;
    },
    [t, cats.byId, accounts.byId, open],
  );

  const noData = !loading && (data?.length ?? 0) === 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View style={{ paddingHorizontal: t.spacing.s4, paddingTop: t.spacing.s2, gap: t.spacing.s3 }}>
        <Text variant="largeTitle" accessibilityRole="header">
          Activity
        </Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search: swiggy >200 last month #work @icici"
          placeholderTextColor={t.colors.text3}
          accessibilityLabel="Search transactions"
          accessibilityHint="Type words, amounts like >200, dates like last month, #tags or @account"
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          style={[t.type.body, { color: t.colors.text, backgroundColor: t.colors.surface2, borderRadius: t.radius.r2, paddingHorizontal: t.spacing.s3, minHeight: 44 }]}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: t.spacing.s2, paddingHorizontal: t.spacing.s4, paddingVertical: t.spacing.s3 }} style={{ flexGrow: 0 }}>
        {FILTERS.map((f) => (
          <Chip key={f.value} label={f.label} selected={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
      </ScrollView>
      {noData ? (
        <View style={{ paddingHorizontal: t.spacing.s4 }}>
          <EmptyState
            emoji="🧾"
            title="No spending yet"
            line="Paste a bank SMS or add one by hand."
            primary={{ label: 'Paste messages', onPress: () => router.push('/inbox') }}
            secondary={{ label: 'Add expense', onPress: () => router.push('/txn/new') }}
          />
        </View>
      ) : (
        <FlashList
          data={items}
          renderItem={renderItem}
          keyExtractor={(i) => i.key}
          getItemType={(i) => i.type}
          contentContainerStyle={{ paddingBottom: 120 }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={t.colors.text2} />}
          ListEmptyComponent={
            !loading ? (
              <View style={{ paddingHorizontal: t.spacing.s4 }}>
                <EmptyState emoji={filter === 'review' ? '✅' : '🔎'} title={filter === 'review' ? 'All caught up ✓' : 'Nothing matches'} line={filter === 'review' ? undefined : 'Try fewer words or another filter.'} />
              </View>
            ) : null
          }
        />
      )}
      <Fab onPress={() => router.push('/txn/new')} />
    </SafeAreaView>
  );
}

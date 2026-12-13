import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { dayLabel } from '../../core/format';
import { parseQuery } from '../../core/search/query';
import { appCtx } from '../../data/app-ctx';
import { listTxns } from '../../data/repos/transactions';
import { deleteTxns, recategoriseMany, restoreTxns } from '../../data/services/txn-actions';
import { BULK_BAR_HEIGHT, BulkBar } from '../../features/activity/BulkBar';
import { buildSections, type ActivityFilter, type ActivityItem } from '../../features/activity/buildSections';
import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';
import { TxnRow } from '../../features/txn/TxnRow';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { useQuickTagStore } from '../../state/quicktag-store';
import { showToast } from '../../state/toast-store';
import { Amount, Banner, Chip, EmptyState, Fab, Text } from '../../ui/components';
import { useTabBarClearance } from '../../ui/layout';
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
  const clearance = useTabBarClearance();
  const params = useLocalSearchParams<{ filter?: ActivityFilter }>();
  const [filter, setFilter] = useState<ActivityFilter>(params.filter ?? 'all');
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const { data, loading, reload } = useData((ctx) => listTxns(ctx), []);
  const cats = useCategories(true);
  const accounts = useAccounts(true);
  const untagged = useUntaggedCount();
  const requestQuickTag = useQuickTagStore((s) => s.requestOpen);

  const items = useMemo(
    () =>
      buildSections(data ?? [], filter, parseQuery(deferred), {
        categoryName: (id) => (id ? (cats.byId.get(id)?.name ?? '') : ''),
        accountLabel: (id) => (id ? (accounts.byId.get(id)?.label ?? '') : ''),
      }),
    [data, filter, deferred, cats.byId, accounts.byId],
  );

  const [selected, setSelected] = useState<Set<string> | null>(null);
  const toggle = useCallback(
    (id: string) =>
      setSelected((s) => {
        const next = new Set(s ?? []);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  const open = useCallback(
    (id: string) => (selected ? toggle(id) : router.push({ pathname: '/txn/[id]', params: { id } })),
    [selected, toggle],
  );
  const startSelect = useCallback((id: string) => setSelected((s) => s ?? new Set([id])), []);

  const moveTo = (categoryId: string) => {
    const ids = [...(selected ?? [])];
    const name = cats.byId.get(categoryId)?.name ?? 'this category';
    if (ids.length === 0) return;
    Alert.alert(
      `Move ${ids.length} ${ids.length === 1 ? 'entry' : 'entries'} to ${name}?`,
      'They will be marked as checked, and Paisa Book learns from them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move',
          onPress: () =>
            void recategoriseMany(appCtx(), ids, categoryId)
              .then((n) => {
                setSelected(null);
                notifyDataChanged();
                showToast(`Moved ${n} to ${name}`);
              })
              .catch((e: unknown) => {
                safeLog('bulk move', String(e));
                showToast('Nothing was changed. Try again.');
              }),
        },
      ],
    );
  };

  const deleteSelected = () => {
    const ids = [...(selected ?? [])];
    if (ids.length === 0) return;
    const what = ids.length === 1 ? '1 entry' : `${ids.length} entries`;
    Alert.alert(`Delete ${what}?`, 'You can undo this for a few seconds.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void deleteTxns(appCtx(), ids)
            .then(() => {
              setSelected(null);
              notifyDataChanged();
              showToast(`Deleted ${what}`, {
                label: 'Undo',
                onPress: () =>
                  void restoreTxns(appCtx(), ids)
                    .then(notifyDataChanged)
                    .catch((e: unknown) => {
                      safeLog('bulk restore', String(e));
                      Alert.alert('Could not bring them back', 'Add them again by hand.');
                    }),
              });
            })
            .catch((e: unknown) => {
              safeLog('bulk delete', String(e));
              Alert.alert('Could not delete', 'Nothing was changed. Try again.');
            }),
      },
    ]);
  };

  const renderItem = useCallback(
    ({ item }: { item: ActivityItem }) => {
      if (item.type === 'header') {
        return (
          <View
            accessibilityRole="header"
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingHorizontal: t.spacing.s4,
              paddingTop: t.spacing.s4,
              paddingBottom: t.spacing.s1,
              backgroundColor: t.colors.bg,
            }}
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
      return (
        <TxnRow
          txn={item.txn}
          category={item.txn.categoryId ? cats.byId.get(item.txn.categoryId) : null}
          account={item.txn.accountId ? accounts.byId.get(item.txn.accountId) : null}
          onPress={open}
          onLongPress={startSelect}
          selected={selected ? selected.has(item.txn.id) : undefined}
        />
      );
    },
    [t, cats.byId, accounts.byId, open, startSelect, selected],
  );

  const noData = !loading && (data?.length ?? 0) === 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <View style={{ paddingHorizontal: t.spacing.s4, paddingTop: t.spacing.s2, gap: t.spacing.s3 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="largeTitle" accessibilityRole="header">
            Activity
          </Text>
          {!noData ? (
            <Pressable
              onPress={() => setSelected((s) => (s ? null : new Set()))}
              accessibilityRole="button"
              accessibilityLabel={selected ? 'Done selecting' : 'Select entries to change their category'}
              hitSlop={8}
              style={{ minHeight: 44, justifyContent: 'center' }}
            >
              <Text variant="headline" tone="accent">
                {selected ? 'Done' : 'Select'}
              </Text>
            </Pressable>
          ) : null}
        </View>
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
          style={[
            t.type.body,
            {
              color: t.colors.text,
              backgroundColor: t.colors.surface2,
              borderRadius: t.radius.r2,
              paddingHorizontal: t.spacing.s3,
              minHeight: 44,
            },
          ]}
        />
        {untagged > 0 && !selected ? (
          <Banner
            title={untagged === 1 ? '1 payment to tag' : `${untagged} payments to tag`}
            line="Say what it was and who it was for. Tap to start."
            onPress={requestQuickTag}
          />
        ) : null}
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: t.spacing.s2, paddingHorizontal: t.spacing.s4, paddingVertical: t.spacing.s3 }}
        style={{ flexGrow: 0 }}
      >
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
          contentContainerStyle={{ paddingBottom: clearance + (selected ? BULK_BAR_HEIGHT + t.spacing.s4 : 96) }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={t.colors.text2} />}
          ListEmptyComponent={
            !loading ? (
              <View style={{ paddingHorizontal: t.spacing.s4 }}>
                <EmptyState
                  emoji={filter === 'review' ? '✅' : '🔎'}
                  title={filter === 'review' ? 'All caught up ✓' : 'Nothing matches'}
                  line={filter === 'review' ? undefined : 'Try fewer words or another filter.'}
                />
              </View>
            ) : null
          }
        />
      )}
      {selected ? (
        <BulkBar
          count={selected.size}
          categories={cats.list}
          onMove={moveTo}
          onDelete={deleteSelected}
          onCancel={() => setSelected(null)}
        />
      ) : (
        <Fab onPress={() => router.push('/txn/new')} />
      )}
    </SafeAreaView>
  );
}

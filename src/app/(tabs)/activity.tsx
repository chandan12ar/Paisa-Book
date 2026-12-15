import { FlashList } from '@shopify/flash-list';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';

import { formatINR } from '../../core/money';
import { monthLabel } from '../../core/dates';
import { parseQuery } from '../../core/search/query';
import { appCtx } from '../../data/app-ctx';
import { listTxns, restoreTxn, type TxnView } from '../../data/repos/transactions';
import { deleteTxn, deleteTxns, recategoriseMany, restoreTxns } from '../../data/services/txn-actions';
import { BULK_BAR_HEIGHT, BulkBar } from '../../features/activity/BulkBar';
import {
  buildSections,
  headerIndices,
  isActivityFilter,
  monthRange,
  summarise,
  type ActivityFilter,
  type ActivityItem,
} from '../../features/activity/buildSections';
import { CategoryFilterSheet } from '../../features/activity/CategoryFilterSheet';
import { DayHeader } from '../../features/activity/DayHeader';
import { HistoryRow } from '../../features/activity/HistoryRow';
import { HistorySummary } from '../../features/activity/HistorySummary';
import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { safeLog } from '../../security/privacy';
import { notifyDataChanged } from '../../state/data-store';
import { useSelectedMonth } from '../../state/month-store';
import { useQuickTagStore } from '../../state/quicktag-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Chip, EmptyState, Eyebrow, Fab, MonthSwitcher, Screen, Segmented, Text } from '../../ui/components';
import { CategoryIcon, Icon } from '../../ui/icons';
import { useTabBarClearance } from '../../ui/layout';
import { useTheme } from '../../ui/theme';

const FILTERS: { value: ActivityFilter; label: string; icon: string }[] = [
  { value: 'all', label: 'All', icon: 'list' },
  { value: 'review', label: 'To review', icon: 'alert-circle' },
  { value: 'spend', label: 'Spending', icon: 'trending-down' },
  { value: 'income', label: 'Income', icon: 'trending-up' },
  { value: 'emi', label: 'EMIs', icon: 'calendar' },
  { value: 'transfers', label: 'Transfers', icon: 'swap-horizontal' },
];

type Scope = 'month' | 'all';
const SCOPES: { value: Scope; label: string }[] = [
  { value: 'month', label: 'This month' },
  { value: 'all', label: 'All time' },
];

/** Room under the last row so it scrolls clear of the floating tab bar and the + button. */
const END_SPACE = 120;

export default function History() {
  const t = useTheme();
  const clearance = useTabBarClearance();
  const privacy = useUiStore((s) => s.privacyMode);
  const { month, isCurrent } = useSelectedMonth();
  const params = useLocalSearchParams<{ filter?: string; category?: string }>();
  const [filter, setFilter] = useState<ActivityFilter>(isActivityFilter(params.filter) ? params.filter : 'all');
  const [categoryId, setCategoryId] = useState<string | null>(params.category ?? null);
  // Home can deep-link here again while the tab is mounted: follow new params (adjusting state during render).
  const [seen, setSeen] = useState({ filter: params.filter, category: params.category });
  if (seen.filter !== params.filter || seen.category !== params.category) {
    setSeen({ filter: params.filter, category: params.category });
    if (isActivityFilter(params.filter)) setFilter(params.filter);
    if (params.category !== seen.category) setCategoryId(params.category ?? null);
  }
  const [picking, setPicking] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<Scope>('month');
  const deferred = useDeferredValue(query);
  const searching = query.trim().length > 0;
  const allTime = deferred.trim().length > 0 && scope === 'all';

  const { data, loading, reload } = useData((ctx) => listTxns(ctx, allTime ? {} : monthRange(month)), [month, allTime]);
  const anything = useData((ctx) => listTxns(ctx, { limit: 1 }), []);
  const cats = useCategories(true);
  const accounts = useAccounts(true);
  const untagged = useUntaggedCount();
  const requestQuickTag = useQuickTagStore((s) => s.requestOpen);

  const items = useMemo(
    () =>
      buildSections(
        data ?? [],
        filter,
        parseQuery(deferred),
        {
          categoryName: (id) => (id ? (cats.byId.get(id)?.name ?? '') : ''),
          accountLabel: (id) => (id ? (accounts.byId.get(id)?.label ?? '') : ''),
        },
        { categoryId },
      ),
    [data, filter, deferred, cats.byId, accounts.byId, categoryId],
  );
  const summary = useMemo(() => summarise(items), [items]);
  const pickable = useMemo(() => cats.list.filter((c) => !c.hidden), [cats.list]);
  const sticky = useMemo(() => headerIndices(items), [items]);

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

  /** One entry: ask, soft-delete, then offer Undo for a few seconds. */
  const confirmDelete = useCallback(
    (txn: TxnView, title: string) => {
      const id = txn.id;
      Alert.alert(
        `Delete ${title}${privacy ? '' : ` ${formatINR(txn.amount)}`}?`,
        'You can undo this for a few seconds.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () =>
              void deleteTxn(appCtx(), id)
                .then(() => {
                  notifyDataChanged();
                  showToast('Entry deleted', {
                    label: 'Undo',
                    onPress: () =>
                      void restoreTxn(appCtx(), id)
                        .then(notifyDataChanged)
                        .catch((e: unknown) => {
                          safeLog('undo delete failed', String(e));
                          Alert.alert('Could not bring it back', 'Add it again by hand.');
                        }),
                  });
                })
                .catch((e: unknown) => {
                  safeLog('delete failed', String(e));
                  Alert.alert('Could not delete', 'Nothing was changed. Try again.');
                }),
          },
        ],
      );
    },
    [privacy],
  );

  const moveTo = (target: string) => {
    const ids = [...(selected ?? [])];
    const name = cats.byId.get(target)?.name ?? 'this category';
    if (ids.length === 0) return;
    Alert.alert(
      `Move ${ids.length} ${ids.length === 1 ? 'entry' : 'entries'} to ${name}?`,
      'They will be marked as checked, and Paisa Book learns from them.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Move',
          onPress: () =>
            void recategoriseMany(appCtx(), ids, target)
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
      if (item.type === 'header') return <DayHeader date={item.date} spent={item.spent} received={item.received} />;
      return (
        <HistoryRow
          txn={item.txn}
          category={item.txn.categoryId ? cats.byId.get(item.txn.categoryId) : null}
          onPress={open}
          onDelete={confirmDelete}
          onLongPress={startSelect}
          selected={selected ? selected.has(item.txn.id) : undefined}
        />
      );
    },
    [cats.byId, open, confirmDelete, startSelect, selected],
  );

  const noData = !anything.loading && (anything.data?.length ?? 0) === 0;
  const activeCat = categoryId ? cats.byId.get(categoryId) : undefined;
  const monthName = monthLabel(month);
  const filtering = filter !== 'all' || !!categoryId;
  const showFilters = filtersOpen || filtering;

  const pickCategory = useCallback((id: string | null) => {
    setCategoryId(id);
    setPicking(false);
  }, []);

  const selectButton = noData ? null : (
    <Pressable
      onPress={() => setSelected((s) => (s ? null : new Set()))}
      accessibilityRole="button"
      accessibilityLabel={selected ? 'Done selecting' : 'Select entries'}
      hitSlop={8}
      style={{ minHeight: 44, justifyContent: 'center', paddingBottom: t.spacing.s1 }}
    >
      <Text variant="headline" tone="accent">
        {selected ? 'Done' : 'Select'}
      </Text>
    </Pressable>
  );

  const controls = noData ? null : (
    <View style={{ gap: t.spacing.s3, paddingBottom: t.spacing.s2 }}>
      <View style={{ paddingHorizontal: t.spacing.s4, gap: t.spacing.s3 }}>
        <MonthSwitcher />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: t.spacing.s2,
              backgroundColor: t.colors.surface2,
              borderRadius: t.radius.r2,
              paddingHorizontal: t.spacing.s3,
            }}
          >
            <Icon name="search" size={18} tone="tertiary" />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search"
              placeholderTextColor={t.colors.text3}
              accessibilityLabel="Search transactions"
              accessibilityHint="Words, amounts like >200, #tags or @account"
              autoCorrect={false}
              autoCapitalize="none"
              clearButtonMode="while-editing"
              style={[t.type.body, { flex: 1, color: t.colors.text, minHeight: 44 }]}
            />
          </View>
          <Pressable
            onPress={() => setFiltersOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={filtering ? 'Filters, on' : 'Filters'}
            accessibilityState={{ expanded: showFilters }}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: t.radius.r2,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: filtering ? `${t.colors.primary}22` : t.colors.surface2,
              borderWidth: 1,
              borderColor: filtering ? t.colors.primary : 'transparent',
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <Icon name="options-outline" size={20} tone={filtering ? 'accent' : 'secondary'} />
          </Pressable>
        </View>
        {searching ? (
          <Segmented value={scope} options={SCOPES} onChange={setScope} accessibilityLabel="Search in" />
        ) : null}
      </View>
      {showFilters ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ gap: t.spacing.s2, paddingHorizontal: t.spacing.s4 }}
          style={{ flexGrow: 0 }}
        >
          {activeCat ? (
            <Pressable
              onPress={() => setCategoryId(null)}
              accessibilityRole="button"
              accessibilityLabel={`Category ${activeCat.name}. Remove this filter`}
              hitSlop={6}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.spacing.s2,
                minHeight: 44,
                paddingLeft: t.spacing.s1,
                paddingRight: t.spacing.s3,
                borderRadius: t.radius.pill,
                borderWidth: 1,
                borderColor: t.colors.primary,
                backgroundColor: `${t.colors.primary}22`,
                opacity: pressed ? 0.75 : 1,
              })}
            >
              <CategoryIcon category={activeCat} size={32} />
              <Text variant="subhead" style={{ fontWeight: '600' }}>
                {activeCat.name}
              </Text>
              <Icon name="close-circle" size={18} tone="secondary" />
            </Pressable>
          ) : (
            <Chip
              label="Category"
              icon="pricetag"
              onPress={() => setPicking(true)}
              accessibilityHint="Shows a list of categories to pick from"
            />
          )}
          {FILTERS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              icon={f.icon}
              selected={filter === f.value}
              onPress={() => setFilter(f.value)}
            />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const listHeader = (
    <View style={{ paddingHorizontal: t.spacing.s4, paddingTop: t.spacing.s1, gap: t.spacing.s2 }}>
      {allTime ? <Eyebrow>All time</Eyebrow> : null}
      <HistorySummary summary={summary} />
      {untagged > 0 && !selected ? (
        <View style={{ flexDirection: 'row' }}>
          <Chip
            label={`${untagged} to tag`}
            icon="pricetags"
            tone="warning"
            selected
            onPress={requestQuickTag}
            accessibilityLabel={untagged === 1 ? '1 payment to tag' : `${untagged} payments to tag`}
          />
        </View>
      ) : null}
    </View>
  );

  const emptyList = loading ? null : !allTime && (data?.length ?? 0) === 0 ? (
    <EmptyState
      icon="calendar-outline"
      title={`Nothing in ${monthName}`}
      primary={isCurrent ? { label: 'Add expense', onPress: () => router.push('/txn/new') } : undefined}
    />
  ) : filter === 'review' && !searching && !categoryId ? (
    <EmptyState icon="checkmark-done-circle" title="All caught up" />
  ) : (
    <EmptyState icon="search" title="No matches" />
  );

  return (
    <Screen title="History" right={selectButton} scroll={false}>
      {controls}
      {noData ? (
        <View style={{ paddingHorizontal: t.spacing.s4 }}>
          <EmptyState
            icon="receipt-outline"
            title="No entries yet"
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
          stickyHeaderIndices={sticky}
          ListHeaderComponent={listHeader}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingBottom: clearance + (selected ? BULK_BAR_HEIGHT + t.spacing.s4 : END_SPACE),
          }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={t.colors.text2} />}
          ListEmptyComponent={emptyList ? <View style={{ paddingHorizontal: t.spacing.s4 }}>{emptyList}</View> : null}
        />
      )}
      <CategoryFilterSheet
        visible={picking}
        categories={pickable}
        selectedId={categoryId}
        onPick={pickCategory}
        onClose={() => setPicking(false)}
      />
      {selected ? (
        <BulkBar
          count={selected.size}
          categories={cats.list}
          onMove={moveTo}
          onDelete={deleteSelected}
          onCancel={() => setSelected(null)}
        />
      ) : Platform.OS !== 'web' ? (
        // On the web app the bottom bar has its own + button.
        <Fab onPress={() => router.push('/txn/new')} />
      ) : null}
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';

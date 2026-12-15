import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, RefreshControl, View } from 'react-native';

import { budgetPace, categoryChanges, defaultGroups, monthInsightCards, type DashTxn } from '../../core/dashboard';
import { monthLabel, monthOf, todayIST } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { dueReminders } from '../../core/habits/reminders';
import { dayLabel, timeAgo } from '../../core/format';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { setBudget } from '../../data/repos/money';
import { countNeedsReview, countsAsSpend, listTxns, type TxnView } from '../../data/repos/transactions';
import { loadDailySave } from '../../data/services/daily-save';
import { homeMoney, monthWallet } from '../../data/services/home';
import { historyTitle } from '../../features/activity/historyLabels';
import { BudgetCard } from '../../features/dashboard/BudgetCard';
import { ChangeBars } from '../../features/dashboard/ChangeBars';
import { HeatCalendar } from '../../features/dashboard/HeatCalendar';
import { InsightGrid } from '../../features/dashboard/InsightGrid';
import { HealthCard } from '../../features/diag/HealthCard';
import { DailySaveCard } from '../../features/home/DailySaveCard';
import { DueReminderCard } from '../../features/home/DueReminderCard';
import { HomeSkeleton } from '../../features/home/HomeSkeleton';
import { PrivacyToggle } from '../../features/home/PrivacyToggle';
import { RelayPill, type RelayStatus } from '../../features/home/RelayPill';
import { SetupCard } from '../../features/home/SetupCard';
import { buildHomeMonth, foldCategories, monthRange, upcomingDues } from '../../features/home/summary';
import { UpcomingCard } from '../../features/home/UpcomingCard';
import { askAmount } from '../../features/money/askAmount';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { loadRelayState, relayHealth } from '../../relay/manager';
import { notifyDataChanged } from '../../state/data-store';
import { useSelectedMonth } from '../../state/month-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Donut, type DonutSlice } from '../../ui/charts';
import { Banner, EmptyState, Eyebrow, Fab, MonthSwitcher, Screen, StatRow, StatTile, Text } from '../../ui/components';
import { CategoryIcon, categoryIconName, Icon, IconTile, type IconName } from '../../ui/icons';
import { useTabBarClearance } from '../../ui/layout';
import { useTheme } from '../../ui/theme';

/** Fab's size (src/ui/components/Fab.tsx), so the last card ends above it on the phone app. */
const FAB_SIZE = 58;
/** Bottom padding Screen's ScrollView already adds (spacing.s10 × 2). */
const SCREEN_BOTTOM_PADDING = 80;
/** Stop the pull-to-refresh spinner even if a reload brings back nothing new. */
const REFRESH_TIMEOUT_MS = 4000;
/** The web app has Add in its bottom bar; the phone app keeps the floating + button. */
const SHOW_FAB = Platform.OS !== 'web';

function toDash(t: TxnView): DashTxn {
  return {
    id: t.id,
    date: t.date,
    amount: t.amount,
    categoryId: t.categoryId,
    label: t.merchantName?.trim() || t.note?.trim() || null,
    spend: countsAsSpend(t),
  };
}

export default function Dashboard() {
  const t = useTheme();
  const today = todayIST();
  const { month, isCurrent } = useSelectedMonth();
  const cats = useCategories(true);
  const accounts = useAccounts(true);
  const privacy = useUiStore((s) => s.privacyMode);
  const clearance = useTabBarClearance();
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));

  // App-wide state: review count, auto-capture health and this month's money (budget, dues, safe to spend).
  const app = useData(
    async (ctx) => {
      const [review, relay, health, home, dailySave] = await Promise.all([
        countNeedsReview(ctx),
        loadRelayState(),
        relayHealth(ctx),
        homeMoney(ctx, today),
        loadDailySave(ctx),
      ]);
      return { review, relay, health, home, dailySave };
    },
    [today],
  );

  // The month on screen and the one before it, for the comparisons.
  const monthData = useData(
    async (ctx) => {
      const [txns, prevTxns, wallet] = await Promise.all([
        listTxns(ctx, monthRange(month)),
        listTxns(ctx, monthRange(addMonths(month, -1))),
        monthWallet(ctx, month),
      ]);
      return { month, txns, prevTxns, view: buildHomeMonth(txns, prevTxns, month, today), wallet };
    },
    [month, today],
  );

  // Pull to refresh: the spinner shows until the month's data comes back as a new object (or the timeout).
  const [pulledFrom, setPulledFrom] = useState<{ data: unknown } | null>(null);
  const refreshing = pulledFrom != null && pulledFrom.data === monthData.data;
  const { reload: reloadApp } = app;
  const { reload: reloadMonth, data: currentMonthData } = monthData;
  const onRefresh = useCallback(() => {
    setPulledFrom({ data: currentMonthData });
    reloadApp();
    reloadMonth();
  }, [reloadApp, reloadMonth, currentMonthData]);
  useEffect(() => {
    if (!pulledFrom) return;
    const timer = setTimeout(() => setPulledFrom(null), REFRESH_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [pulledFrom]);

  // The heat-map day whose entries show under the calendar; cleared when the month changes.
  const [picked, setPicked] = useState<{ month: string; day: number } | null>(null);
  const day = picked?.month === month ? picked.day : null;
  const setDay = useCallback((d: number | null) => setPicked(d == null ? null : { month, day: d }), [month]);

  const openTxn = useCallback((id: string) => router.push({ pathname: '/txn/[id]', params: { id } }), []);
  const openCategory = useCallback(
    (id: string | null) =>
      id ? router.push({ pathname: '/activity', params: { category: id } }) : router.push('/activity'),
    [],
  );

  // Month data left over from the month before a switch is not shown: the skeleton is, until the new one lands.
  const md = monthData.data?.month === month ? monthData.data : undefined;
  const a = app.data;
  const ready = md && a;

  const derived = useMemo(() => {
    if (!md) return null;
    const v = md.view;
    const dash = [...md.txns, ...md.prevTxns].map(toDash);
    const groups = defaultGroups(cats.list.map((c) => ({ id: c.id, name: c.name })));
    const prevTotals = buildHomeMonth(md.prevTxns, [], v.prevMonth, today);
    return {
      pace: budgetPace({
        spent: md.wallet.total != null ? md.wallet.spent : v.spent,
        budget: md.wallet.total,
        daysElapsed: v.daysElapsed,
        daysInMonth: v.daysInMonth,
      }),
      insights: monthInsightCards({ txns: dash, month, today, groups }),
      changes: categoryChanges(v.byCategory, prevTotals.byCategory, 8),
    };
  }, [md, cats.list, month, today]);

  const slices = useMemo<DonutSlice[]>(() => {
    if (!md) return [];
    return foldCategories(md.view.byCategory, 6).map((c) => {
      if (c.key === 'other')
        return {
          key: c.key,
          label: `Other (${c.folded ?? 0})`,
          value: c.amount,
          color: t.colors.seriesMuted,
          icon: 'ellipsis-horizontal',
        };
      const cat = c.categoryId ? cats.byId.get(c.categoryId) : undefined;
      return {
        key: c.key,
        label: cat?.name ?? 'Uncategorised',
        value: c.amount,
        color: cat?.color ?? t.colors.text3,
        icon: categoryIconName(cat ?? null),
      };
    });
  }, [md, cats.byId, t.colors.seriesMuted, t.colors.text3]);

  const editBudget = useCallback(() => {
    const w = md?.wallet;
    const has = w?.base != null && w.base > 0;
    askAmount(
      'Monthly budget',
      'How much do you want to spend a month?',
      (p) => {
        void setBudget(appCtx(), 'default', p, w?.rollover ?? false)
          .then(() => {
            notifyDataChanged();
            showToast('Budget saved');
          })
          .catch(() => showToast('Could not save the budget'));
      },
      [],
      has ? String(Math.round(w.base! / 100)) : '',
    );
  }, [md]);

  const relayStatus: { status: RelayStatus; line: string } | null = !a
    ? null
    : !a.relay.paired
      ? a.home.setup.hidden
        ? { status: 'off', line: 'Auto-capture off · Set it up' }
        : null // the setup checklist already has this step while it shows
      : a.health.lastError
        ? { status: 'problem', line: 'Auto-capture has a problem · Tap to see' }
        : null; // all good: nothing to say

  const monthName = monthLabel(month, 'long').split(' ')[0]!;
  const prevName = md ? monthLabel(md.view.prevMonth, 'long').split(' ')[0]! : '';
  // The stat tile is narrow, so it uses the short month name (Nov).
  const prevShort = md ? monthLabel(md.view.prevMonth, 'abbr') : '';
  const bottomSpace = SHOW_FAB
    ? Math.max(0, clearance + FAB_SIZE + t.spacing.s3 + t.spacing.s4 - SCREEN_BOTTOM_PADDING)
    : 0;
  const dayDate = day != null ? `${month}-${String(day).padStart(2, '0')}` : null;
  const dayTxns = md && dayDate ? md.txns.filter((x) => x.date === dayDate && !x.deletedAt) : [];
  // Overdue or due within a week: the reminder card at the top. The rest of the month's dues list below it.
  const reminders = a && isCurrent ? dueReminders([...a.home.dueThisMonth, ...a.home.next7], today, 7) : [];
  const reminded = new Set(reminders.slice(0, 3).map((r) => r.id));
  const upcoming =
    a && isCurrent
      ? upcomingDues(a.home.dueThisMonth, a.home.next7, 6)
          .filter((d) => !reminded.has(d.id))
          .slice(0, 3)
      : [];
  const sts = a?.home.sts;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title="Dashboard"
        right={<PrivacyToggle />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.text2} />}
      >
        <MonthSwitcher />

        <HealthCard />

        {a && a.review > 0 ? (
          <Banner
            tone="warn"
            title={a.review === 1 ? '1 entry to check' : `${a.review} entries to check`}
            onPress={() => router.push('/review')}
          />
        ) : null}

        {monthData.error && !md ? (
          <Banner tone="danger" title="Could not load this month" line="Pull down to try again." onPress={onRefresh} />
        ) : !ready || !derived ? (
          <HomeSkeleton />
        ) : (
          <>
            {isCurrent && !a.home.setup.hidden ? (
              <SetupCard state={{ ...a.home.setup, capture: a.relay.paired }} />
            ) : null}
            {relayStatus ? <RelayPill {...relayStatus} onPress={() => router.push('/relay')} /> : null}

            {reminders.length ? (
              <DueReminderCard
                items={reminders}
                accounts={accounts.byId}
                onOpen={(id) => router.push({ pathname: '/emi/[id]', params: { id } })}
              />
            ) : null}

            <BudgetCard
              total={md.wallet.total}
              spent={md.wallet.total != null ? md.wallet.spent : md.view.spent}
              pace={derived.pace}
              showPace={isCurrent}
              onEdit={editBudget}
            />

            {!isCurrent && md.view.count === 0 ? (
              <EmptyState icon="receipt" title={`Nothing recorded in ${monthName}`} />
            ) : null}

            <StatRow>
              <StatTile
                label="Spent"
                accent={t.colors.primary}
                value={money(md.view.spent)}
                sub={
                  md.view.delta
                    ? md.view.delta.direction === 'same'
                      ? `Same as ${prevShort}`
                      : `${md.view.delta.direction === 'up' ? '↑' : '↓'}${Math.min(999, md.view.delta.pct)}% vs ${prevShort}`
                    : undefined
                }
              />
              <StatTile
                label="Per day"
                accent={t.colors.gold}
                value={money(Math.round(md.view.average / 100) * 100)}
                sub={`${md.view.daysElapsed} days`}
              />
              <StatTile
                label="Entries"
                accent={t.colors.series[2]}
                value={String(md.view.count)}
                sub={md.view.received > 0 ? `+${money(md.view.received)} in` : undefined}
                onPress={() => router.push('/activity')}
              />
            </StatRow>

            {isCurrent ? <DailySaveCard data={a.dailySave} /> : null}

            {isCurrent && sts?.status === 'ok' ? (
              <Pressable
                onPress={() => router.push('/money')}
                accessibilityRole="button"
                accessibilityLabel={`Safe to spend, ${privacy ? 'amount hidden' : spokenINR(sts.perDay)} a day until ${dayLabel(sts.until)}. Opens Money`}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: t.spacing.s3,
                  backgroundColor: t.colors.surface,
                  borderRadius: t.radius.r3,
                  borderWidth: 1,
                  borderColor: t.colors.border,
                  paddingHorizontal: t.spacing.s3,
                  paddingVertical: t.spacing.s3,
                  opacity: pressed ? 0.8 : 1,
                })}
              >
                <IconTile name="shield-checkmark" color={t.colors.success} size={32} />
                <View style={{ flex: 1 }}>
                  <Text variant="caption" tone="secondary">
                    Safe to spend
                  </Text>
                  <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
                    {`${money(sts.perDay)} a day`}
                  </Text>
                </View>
                <Text variant="caption" tone="tertiary">{`till ${dayLabel(sts.until)} · ${timeAgo(sts.basedOn)}`}</Text>
              </Pressable>
            ) : null}

            {md.view.spent > 0 || isCurrent ? (
              <HeatCalendar
                month={month}
                daily={md.view.daily}
                todayDay={isCurrent ? md.view.daysElapsed : null}
                selected={day}
                onSelect={setDay}
              />
            ) : null}

            {dayDate ? (
              <View
                testID="dashboard-day"
                style={{
                  backgroundColor: t.colors.surface,
                  borderRadius: t.radius.r4,
                  borderWidth: 1,
                  borderColor: t.colors.border,
                  padding: t.spacing.s4,
                  gap: t.spacing.s3,
                }}
              >
                <Eyebrow
                  right={
                    <Text variant="subhead" style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}>
                      {money(md.view.daily[day! - 1] ?? 0)}
                    </Text>
                  }
                >
                  {dayLabel(dayDate)}
                </Eyebrow>
                {dayTxns.length === 0 ? (
                  <Text variant="footnote" tone="tertiary">
                    No entries
                  </Text>
                ) : (
                  dayTxns.map((x) => {
                    const cat = x.categoryId ? cats.byId.get(x.categoryId) : null;
                    const credit = x.direction === 'credit';
                    return (
                      <Pressable
                        key={x.id}
                        onPress={() => openTxn(x.id)}
                        accessibilityRole="button"
                        accessibilityLabel={`${historyTitle(x, cat)}, ${privacy ? 'amount hidden' : spokenINR(x.amount)}`}
                        style={({ pressed }) => ({
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: t.spacing.s3,
                          opacity: pressed ? 0.7 : 1,
                        })}
                      >
                        <CategoryIcon category={cat} size={30} />
                        <View style={{ flex: 1 }}>
                          <Text variant="subhead" numberOfLines={1}>
                            {historyTitle(x, cat)}
                          </Text>
                          {x.merchantName || x.note ? (
                            <Text variant="caption" tone="tertiary" numberOfLines={1}>
                              {x.note?.trim() || x.merchantName}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          variant="subhead"
                          tone={credit ? 'success' : 'primary'}
                          style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}
                        >
                          {privacy ? MASKED_AMOUNT : formatINR(x.amount, { signed: credit })}
                        </Text>
                      </Pressable>
                    );
                  })
                )}
              </View>
            ) : null}

            {slices.length ? (
              <View
                style={{
                  backgroundColor: t.colors.surface,
                  borderRadius: t.radius.r4,
                  borderWidth: 1,
                  borderColor: t.colors.border,
                  padding: t.spacing.s4,
                  gap: t.spacing.s3,
                }}
              >
                <Eyebrow>Category share</Eyebrow>
                <Donut
                  slices={slices}
                  size={176}
                  thickness={22}
                  centerLabel="Spent"
                  onPressRow={(key) => openCategory(key === 'other' || key === 'uncategorised' ? null : key)}
                />
              </View>
            ) : null}

            <ChangeBars rows={derived.changes} categories={cats.byId} prevName={prevName} onOpen={openCategory} />

            <InsightGrid
              cards={derived.insights}
              onOpenTxn={openTxn}
              onOpenDay={(date) => (monthOf(date) === month ? setDay(Number(date.slice(8, 10))) : undefined)}
            />

            {isCurrent
              ? a.home.limits.map((l) => {
                  const name = cats.byId.get(l.categoryId)?.name ?? l.name;
                  return (
                    <Banner
                      key={l.categoryId}
                      tone={l.spent >= l.limit ? 'danger' : 'warn'}
                      title={`${name}: ${l.spent >= l.limit ? 'over' : 'near'} limit`}
                      line={privacy ? undefined : `${formatINR(l.spent)} of ${formatINR(l.limit)}`}
                      onPress={() => openCategory(l.categoryId)}
                    />
                  );
                })
              : null}

            <UpcomingCard
              items={upcoming}
              today={today}
              accounts={accounts.byId}
              onOpen={(id) => router.push({ pathname: '/emi/[id]', params: { id } })}
              onSeeAll={() => router.push('/emis')}
            />

            <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
              <Shortcut
                icon="sparkles"
                color={t.colors.series[6]!}
                label="Intelligence"
                onPress={() => router.push('/insights')}
              />
              <Shortcut
                icon="calendar"
                color={t.colors.series[0]!}
                label="EMIs and bills"
                onPress={() => router.push('/emis')}
              />
            </View>

            {a.home.backupDue ? (
              <Banner tone="warn" title="Time for a backup" onPress={() => router.push('/backup')} />
            ) : null}
          </>
        )}

        {/* Ends the content above the + button on the phone app. */}
        <View testID="home-bottom-space" style={{ height: bottomSpace }} />
      </Screen>
      {SHOW_FAB ? <Fab onPress={() => router.push('/txn/new')} /> : null}
    </View>
  );
}

function Shortcut({
  icon,
  color,
  label,
  onPress,
}: {
  icon: IconName;
  color: string;
  label: string;
  onPress: () => void;
}) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Open ${label}`}
      style={({ pressed }) => ({
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: t.spacing.s2,
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r3,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.s3,
        minHeight: 56,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <IconTile name={icon} color={color} size={30} />
      <Text variant="subhead" numberOfLines={2} style={{ flex: 1, fontWeight: '600' }}>
        {label}
      </Text>
      <Icon name="chevron-forward" size={14} tone="tertiary" />
    </Pressable>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../../ui/ScreenError';

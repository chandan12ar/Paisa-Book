import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';

import { monthLabel, monthOf, todayIST } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { dayLabel, greeting, timeAgo } from '../../core/format';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { countNeedsReview, listTxns } from '../../data/repos/transactions';
import { homeMoney, monthWallet } from '../../data/services/home';
import { DayByDay } from '../../features/home/DayByDay';
import { HomeHero, type HeroBudget } from '../../features/home/HomeHero';
import { HomeSkeleton } from '../../features/home/HomeSkeleton';
import { PrivacyToggle } from '../../features/home/PrivacyToggle';
import { QuickActions, type QuickAction } from '../../features/home/QuickActions';
import { RelayPill, type RelayStatus } from '../../features/home/RelayPill';
import { SetupCard } from '../../features/home/SetupCard';
import {
  buildHomeMonth,
  dueTotal,
  leftThisMonth,
  monthRange,
  monthTitle,
  upcomingDues,
} from '../../features/home/summary';
import { UpcomingCard } from '../../features/home/UpcomingCard';
import { WhereItWent } from '../../features/home/WhereItWent';
import { useUntaggedCount } from '../../features/quicktag/useUntaggedCount';
import { TxnRow } from '../../features/txn/TxnRow';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { loadRelayState, relayHealth } from '../../relay/manager';
import { useSelectedMonth } from '../../state/month-store';
import { useQuickTagStore } from '../../state/quicktag-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Banner, Card, EmptyState, Fab, MonthSwitcher, Screen, SectionHeader, Text } from '../../ui/components';
import { Icon, IconTile } from '../../ui/icons';
import { useTabBarClearance } from '../../ui/layout';
import { useTheme } from '../../ui/theme';

/** Fab's size (src/ui/components/Fab.tsx) and its gap above the tab bar, so the last card ends above it. */
const FAB_SIZE = 58;
/** Bottom padding Screen's ScrollView already adds (spacing.s10 × 2). */
const SCREEN_BOTTOM_PADDING = 80;
/** Stop the pull-to-refresh spinner even if a reload brings back nothing new. */
const REFRESH_TIMEOUT_MS = 4000;

export default function Home() {
  const t = useTheme();
  const today = todayIST();
  const { month, isCurrent } = useSelectedMonth();
  const cats = useCategories(true);
  const accounts = useAccounts(true);
  const untagged = useUntaggedCount();
  const requestQuickTag = useQuickTagStore((s) => s.requestOpen);
  const privacy = useUiStore((s) => s.privacyMode);
  const clearance = useTabBarClearance();

  // App-wide state: review count, auto-capture health and this month's money (safe to spend, dues, budget).
  const app = useData(
    async (ctx) => {
      const [review, relay, health, money] = await Promise.all([
        countNeedsReview(ctx),
        loadRelayState(),
        relayHealth(ctx),
        homeMoney(ctx, today),
      ]);
      return { review, relay, health, money };
    },
    [today],
  );

  // The month on screen and the one before it, for the comparison.
  const monthData = useData(
    async (ctx) => {
      const [txns, prevTxns, wallet] = await Promise.all([
        listTxns(ctx, monthRange(month)),
        listTxns(ctx, monthRange(addMonths(month, -1))),
        month === monthOf(today) ? Promise.resolve(null) : monthWallet(ctx, month),
      ]);
      return { month, view: buildHomeMonth(txns, prevTxns, month, today), recent: txns.slice(0, 5), wallet };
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

  const openTxn = useCallback((id: string) => router.push({ pathname: '/txn/[id]', params: { id } }), []);

  const quickActions = useMemo<QuickAction[]>(
    () => [
      {
        key: 'add',
        label: 'Add',
        icon: 'add-circle',
        hint: 'Adds an entry by hand',
        onPress: () => router.push('/txn/new'),
      },
      {
        key: 'paste',
        label: 'Paste SMS',
        icon: 'clipboard',
        hint: 'Reads bank messages you paste',
        onPress: () => router.push('/inbox'),
      },
      {
        key: 'tag',
        label: 'Quick tag',
        icon: 'pricetags',
        hint: 'Tags captured payments one by one',
        badge: untagged,
        onPress: () => (untagged > 0 ? requestQuickTag() : showToast('Nothing waiting for a tag.')),
      },
      {
        key: 'import',
        label: 'Import',
        icon: 'cloud-download',
        hint: 'Brings in your old tracker',
        onPress: () => router.push('/import'),
      },
    ],
    [untagged, requestQuickTag],
  );

  // Month data left over from the month before a switch is not shown: the skeleton is, until the new one lands.
  const md = monthData.data?.month === month ? monthData.data : undefined;
  const a = app.data;
  const money = a?.money;
  const ready = md && a;

  const title = monthTitle(month, today, greeting());
  const bottomSpace = Math.max(0, clearance + FAB_SIZE + t.spacing.s3 + t.spacing.s4 - SCREEN_BOTTOM_PADDING);

  let hero = null;
  if (ready && money) {
    const view = md.view;
    const dues = isCurrent ? money.dueThisMonth : [];
    const dueLeft = dueTotal(dues);
    const left = leftThisMonth({ received: view.received, spent: view.spent, emiPaid: view.emiPaid, dueLeft });
    const taken = [
      'spending',
      view.emiPaid ? 'EMIs paid' : null,
      dueLeft ? 'EMIs and bills still due this month' : null,
    ].filter(Boolean);
    const leftNote = `Money received minus ${taken.join(', ').replace(/, ([^,]*)$/, ' and $1')}`;
    const w = isCurrent ? money.wallet : md.wallet;
    const budget: HeroBudget | null =
      w && w.total != null ? { total: w.total, spent: w.spent, carried: w.carried } : null;
    hero = <HomeHero view={view} left={left} leftNote={leftNote} budget={budget} />;
  }

  const relayStatus: { status: RelayStatus; line: string } | null = !a
    ? null
    : !a.relay.paired
      ? a.money.setup.hidden
        ? { status: 'off', line: 'Auto-capture off · Set it up' }
        : null // the setup checklist already has this step while it shows
      : a.health.lastError
        ? { status: 'problem', line: 'Auto-capture has a problem · Tap to see' }
        : { status: 'on', line: `Auto-capture on · last message ${timeAgo(a.health.lastMessage)}` };

  const sts = money?.sts;
  const upcoming = money && isCurrent ? upcomingDues(money.dueThisMonth, money.next7, 4) : [];
  const monthName = monthLabel(month, 'long').split(' ')[0]!;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title={title}
        right={<PrivacyToggle />}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.colors.text2} />}
      >
        <MonthSwitcher />

        {a && a.review > 0 ? (
          <Banner
            tone="warn"
            title={a.review === 1 ? '1 transaction to check' : `${a.review} transactions to check`}
            line="A tap each. It teaches me for next time."
            onPress={() => router.push('/review')}
          />
        ) : null}

        {monthData.error && !md ? (
          <Banner tone="danger" title="Could not load this month" line="Pull down to try again." onPress={onRefresh} />
        ) : !ready ? (
          <HomeSkeleton />
        ) : (
          <>
            {hero}

            {isCurrent && money && !money.setup.hidden ? (
              <SetupCard state={{ ...money.setup, capture: a.relay.paired }} />
            ) : null}

            <QuickActions actions={quickActions} />

            {relayStatus ? <RelayPill {...relayStatus} onPress={() => router.push('/relay')} /> : null}

            {isCurrent && sts?.status === 'ok' ? (
              <Card style={{ paddingVertical: t.spacing.s3 }}>
                <Pressable
                  onPress={() => router.push('/money')}
                  accessibilityRole="button"
                  accessibilityLabel={`Safe to spend today, ${privacy ? 'amount hidden' : spokenINR(sts.perDay)} a day for ${sts.days} days, until ${dayLabel(sts.until)}. Keeps aside bills and EMIs. Opens Money`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3, minHeight: 44 }}
                >
                  <IconTile name="shield-checkmark" color={t.colors.success} size={36} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="footnote" tone="secondary">
                      Safe to spend today
                    </Text>
                    <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
                      {`${privacy ? MASKED_AMOUNT : formatINR(sts.perDay)} a day`}
                    </Text>
                    <Text variant="caption" tone="tertiary" numberOfLines={1}>
                      {`For ${sts.days} days, until ${dayLabel(sts.until)} · balances from ${timeAgo(sts.basedOn)}`}
                    </Text>
                  </View>
                  <Icon name="chevron-forward" size={16} tone="tertiary" />
                </Pressable>
              </Card>
            ) : isCurrent && money?.setup.hidden ? (
              <Banner
                title={"See what's safe to spend"}
                line="Add your account balance and payday, and Home shows a daily number."
                onPress={() => router.push('/accounts')}
              />
            ) : null}

            {isCurrent
              ? money?.limits.map((l) => {
                  const name = cats.byId.get(l.categoryId)?.name ?? l.name;
                  return (
                    <Banner
                      key={l.categoryId}
                      tone={l.spent >= l.limit ? 'danger' : 'warn'}
                      title={`${name}: ${l.spent >= l.limit ? 'over' : 'near'} this month's limit`}
                      line={privacy ? 'Tap to see the entries.' : `${formatINR(l.spent)} of ${formatINR(l.limit)}`}
                      onPress={() => router.push({ pathname: '/activity', params: { category: l.categoryId } })}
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

            {/* A category opens Activity filtered to it (same month, shared store); Other and uncategorised open
                Intelligence, which breaks the month down further. */}
            <WhereItWent
              month={month}
              byCategory={md.view.byCategory}
              categories={cats.byId}
              onOpenCategory={(id) =>
                id ? router.push({ pathname: '/activity', params: { category: id } }) : router.push('/insights')
              }
              onSeeAll={() => router.push('/insights')}
            />

            {md.view.spent > 0 ? (
              <DayByDay
                month={month}
                daily={md.view.daily}
                average={md.view.average}
                todayDay={isCurrent ? md.view.daysElapsed : null}
              />
            ) : null}

            <SectionHeader
              title="Recent"
              action={md.recent.length ? { label: 'See all', onPress: () => router.push('/activity') } : undefined}
            />
            {md.recent.length ? (
              <Card style={{ paddingHorizontal: 0, paddingVertical: t.spacing.s1, gap: 0 }}>
                {md.recent.map((r) => (
                  <TxnRow
                    key={r.id}
                    txn={r}
                    category={r.categoryId ? cats.byId.get(r.categoryId) : null}
                    account={r.accountId ? accounts.byId.get(r.accountId) : null}
                    onPress={openTxn}
                  />
                ))}
              </Card>
            ) : isCurrent ? (
              <EmptyState
                icon="receipt"
                title="Nothing yet this month"
                line="Paste a few bank messages and they turn into entries, or add one by hand."
                primary={{ label: 'Paste bank messages', onPress: () => router.push('/inbox') }}
                secondary={{ label: 'Add by hand', onPress: () => router.push('/txn/new') }}
              />
            ) : (
              <EmptyState
                icon="receipt"
                title={`Nothing recorded in ${monthName}`}
                line="No entries were added for this month."
              />
            )}

            {money?.backupDue ? (
              <Banner
                tone="warn"
                title="Time for a backup"
                line="Your data lives only on this phone. Save an encrypted copy to Files."
                onPress={() => router.push('/backup')}
              />
            ) : null}
          </>
        )}

        {/* Ends the content above the floating tab bar and the + button on every iPhone size. */}
        <View testID="home-bottom-space" style={{ height: bottomSpace }} />
      </Screen>
      <Fab onPress={() => router.push('/txn/new')} />
    </View>
  );
}

import { router } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { todayIST } from '../../core/dates';
import { greeting, timeAgo } from '../../core/format';
import { formatINR } from '../../core/money';
import { countNeedsReview, listTxns } from '../../data/repos/transactions';
import { monthSummary, prevMonthStart } from '../../features/home/summary';
import { TxnRow } from '../../features/txn/TxnRow';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { loadRelayState, relayHealth } from '../../relay/manager';
import { useUiStore } from '../../state/ui-store';
import { Amount, Banner, Button, Card, EmptyState, ProgressBar, Screen, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export default function Home() {
  const t = useTheme();
  const today = todayIST();
  const cats = useCategories();
  const accounts = useAccounts(true);
  const { privacyMode, togglePrivacy } = useUiStore();
  const { data } = useData(
    async (ctx) => {
      const txns = await listTxns(ctx, { from: prevMonthStart(today), to: today });
      const [review, relay, health] = await Promise.all([countNeedsReview(ctx), loadRelayState(), relayHealth(ctx)]);
      return { summary: monthSummary(txns, today), recent: txns.slice(0, 5), review, relay, health };
    },
    [today],
  );
  const open = useCallback((id: string) => router.push({ pathname: '/txn/[id]', params: { id } }), []);

  const eye = (
    <Pressable
      onPress={togglePrivacy}
      accessibilityRole="switch"
      accessibilityState={{ checked: privacyMode }}
      accessibilityLabel="Hide amounts"
      hitSlop={12}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text variant="title2">{privacyMode ? '🙈' : '👁️'}</Text>
    </Pressable>
  );

  if (!data) return <Screen title={greeting()} right={eye}>{null}</Screen>;
  const { summary, recent, review, relay, health } = data;
  const diff = summary.spent - summary.lastMonthToDate;
  const vs =
    summary.lastMonthToDate === 0
      ? null
      : `${privacyMode ? '' : formatINR(Math.abs(diff)) + ' '}${diff > 0 ? 'more' : 'less'} than this point last month`;

  return (
    <Screen title={greeting()} right={eye}>
      <Card>
        <Text variant="footnote" tone="secondary">
          Spent this month
        </Text>
        <Amount paise={summary.spent} variant="largeTitle" />
        {vs ? (
          <Text variant="footnote" tone={diff > 0 ? 'warning' : 'success'}>
            {vs}
          </Text>
        ) : null}
        {summary.received ? (
          <Text variant="footnote" tone="secondary">
            {privacyMode ? 'Income received' : `Received ${formatINR(summary.received)}`}
          </Text>
        ) : null}
        {summary.topCategories.length ? (
          <View style={{ gap: t.spacing.s2, marginTop: t.spacing.s2 }}>
            {summary.topCategories.map((c) => {
              const cat = c.categoryId ? cats.byId.get(c.categoryId) : undefined;
              const name = cat ? `${cat.emoji} ${cat.name}` : 'Uncategorised';
              return (
                <View key={c.categoryId ?? 'none'} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text variant="subhead">{name}</Text>
                    <Amount paise={c.amount} variant="subhead" />
                  </View>
                  <ProgressBar value={summary.spent ? c.amount / summary.spent : 0} color={cat?.color} label={`${name}, share of this month's spend`} />
                </View>
              );
            })}
          </View>
        ) : null}
      </Card>

      {review > 0 ? (
        <Banner tone="warn" title={review === 1 ? '1 transaction to check' : `${review} transactions to check`} line="A tap each. It teaches me for next time." onPress={() => router.push('/review')} />
      ) : null}

      {!relay.paired ? (
        <Banner title="Turn on auto-capture" line="Bank SMS land here on their own. About 10 minutes to set up." onPress={() => router.push('/relay')} />
      ) : health.lastError ? (
        <Banner tone="danger" title="Auto-capture has a problem" line="Tap to see what's wrong." onPress={() => router.push('/relay')} />
      ) : (
        <Text variant="footnote" tone="tertiary">
          {`Auto-capture on · last message ${timeAgo(health.lastMessage)}`}
        </Text>
      )}

      <SectionHeader title="Recent" action={recent.length ? { label: 'See all', onPress: () => router.push('/activity') } : undefined} />
      {recent.length ? (
        <Card style={{ paddingHorizontal: 0, paddingVertical: t.spacing.s1 }}>
          {recent.map((r) => (
            <TxnRow key={r.id} txn={r} category={r.categoryId ? cats.byId.get(r.categoryId) : null} account={r.accountId ? accounts.byId.get(r.accountId) : null} onPress={open} />
          ))}
        </Card>
      ) : (
        <EmptyState
          emoji="🌱"
          title="Nothing yet this month"
          line="Add one by hand, paste a few bank messages, or bring in your old tracker."
          primary={{ label: 'Paste bank messages', onPress: () => router.push('/inbox') }}
          secondary={{ label: 'Import old data', onPress: () => router.push('/import') }}
        />
      )}
      <Button label="Add expense" onPress={() => router.push('/txn/new')} />
    </Screen>
  );
}

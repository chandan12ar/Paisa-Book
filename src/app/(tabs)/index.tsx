import { router } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, View } from 'react-native';

import { todayIST } from '../../core/dates';
import { dayLabel, greeting, timeAgo } from '../../core/format';
import { formatINR, spokenINR } from '../../core/money';
import { countNeedsReview, listTxns } from '../../data/repos/transactions';
import { homeMoney } from '../../data/services/home';
import { monthSummary, prevMonthStart } from '../../features/home/summary';
import { SetupCard } from '../../features/home/SetupCard';
import { TxnRow } from '../../features/txn/TxnRow';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { loadRelayState, relayHealth } from '../../relay/manager';
import { useUiStore } from '../../state/ui-store';
import { Amount, Banner, Card, EmptyState, Fab, ProgressBar, Screen, SectionHeader, Text } from '../../ui/components';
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
      const [review, relay, health, money] = await Promise.all([
        countNeedsReview(ctx),
        loadRelayState(),
        relayHealth(ctx),
        homeMoney(ctx, today),
      ]);
      return { summary: monthSummary(txns, today), recent: txns.slice(0, 5), review, relay, health, money };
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

  if (!data)
    return (
      <Screen title={greeting()} right={eye}>
        {null}
      </Screen>
    );
  const { summary, recent, review, relay, health, money } = data;
  const { sts, wallet } = money;
  const diff = summary.spent - summary.lastMonthToDate;
  const vs =
    summary.lastMonthToDate === 0
      ? null
      : `${privacyMode ? '' : formatINR(Math.abs(diff)) + ' '}${diff > 0 ? 'more' : 'less'} than this point last month`;

  return (
    <View style={{ flex: 1 }}>
      <Screen title={greeting()} right={eye}>
        {review > 0 ? (
          <Banner
            tone="warn"
            title={review === 1 ? '1 transaction to check' : `${review} transactions to check`}
            line="A tap each. It teaches me for next time."
            onPress={() => router.push('/review')}
          />
        ) : null}
        {!money.setup.hidden ? <SetupCard state={{ ...money.setup, capture: relay.paired }} /> : null}
        {sts.status === 'ok' ? (
          <Card>
            <Pressable
              onPress={() => router.push('/money')}
              accessibilityRole="button"
              accessibilityLabel={`Safe to spend today, ${privacyMode ? 'amount hidden' : spokenINR(sts.perDay)}. ${sts.days} days until ${dayLabel(sts.until)}. Opens Money`}
              style={{ gap: t.spacing.s1 }}
            >
              <Text variant="footnote" tone="secondary">
                Safe to spend today
              </Text>
              <Amount paise={sts.perDay} variant="largeTitle" direction={sts.perDay === 0 ? 'neutral' : 'credit'} />
              <Text variant="footnote" tone="secondary">
                {`For each of the next ${sts.days} days, until ${dayLabel(sts.until)}. Keeps aside ${privacyMode ? 'your' : formatINR(sts.dues)} bills and EMIs${sts.savings ? ` and ${privacyMode ? 'your' : formatINR(sts.savings)} savings` : ''}.`}
              </Text>
              <Text variant="caption" tone="tertiary">
                {`Based on balances from ${timeAgo(sts.basedOn)}${sts.unknownDues ? ` · ${sts.unknownDues} bill without an amount not counted` : ''}`}
              </Text>
            </Pressable>
          </Card>
        ) : money.setup.hidden ? (
          <Banner
            title="See what's safe to spend"
            line="Add your account balance and payday, and Home shows a daily number."
            onPress={() => router.push('/accounts')}
          />
        ) : null}

        {money.limits.map((l) => (
          <Banner
            key={l.categoryId}
            tone={l.spent >= l.limit ? 'danger' : 'warn'}
            title={`${l.name}: ${l.spent >= l.limit ? 'over' : 'near'} this month's limit`}
            line={privacyMode ? 'Tap to see the entries.' : `${formatINR(l.spent)} of ${formatINR(l.limit)}`}
            onPress={() => router.push('/activity')}
          />
        ))}

        {wallet.total != null ? (
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="headline">{"This month's budget"}</Text>
              <Text variant="subhead" tone={wallet.left != null && wallet.left < 0 ? 'danger' : 'secondary'}>
                {wallet.left != null && wallet.left < 0 ? 'Over' : 'Left'}
              </Text>
            </View>
            <Amount paise={Math.abs(wallet.left ?? 0)} variant="title2" />
            <ProgressBar
              value={wallet.total ? Math.min(1, wallet.spent / wallet.total) : 0}
              color={
                wallet.spent > wallet.total
                  ? t.colors.danger
                  : wallet.spent > wallet.total * 0.8
                    ? t.colors.warning
                    : t.colors.success
              }
              label={`${Math.round((wallet.spent / Math.max(1, wallet.total)) * 100)} percent of this month's budget used`}
            />
            <Text variant="footnote" tone="secondary">
              {privacyMode
                ? 'Amounts hidden'
                : `${formatINR(wallet.spent)} of ${formatINR(wallet.total)}${wallet.carried ? ` (includes ${formatINR(wallet.carried)} carried over)` : ''}`}
            </Text>
          </Card>
        ) : null}

        {money.backupDue ? (
          <Banner
            tone="warn"
            title="Time for a backup"
            line="Your data lives only on this phone. Save an encrypted copy to Files."
            onPress={() => router.push('/backup')}
          />
        ) : null}

        {money.next7.length ? (
          <>
            <SectionHeader title="Next 7 days" action={{ label: 'EMIs', onPress: () => router.push('/emis') }} />
            <Card style={{ paddingHorizontal: 0, paddingVertical: t.spacing.s1 }}>
              {money.next7.map((n) => (
                <Pressable
                  key={n.id}
                  onPress={() => router.push({ pathname: '/emi/[id]', params: { id: n.obligationId } })}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.name}, due ${dayLabel(n.dueDate)}${n.amount != null && !privacyMode ? `, ${spokenINR(n.amount)}` : ''}`}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    minHeight: 48,
                    paddingHorizontal: t.spacing.s4,
                  }}
                >
                  <View>
                    <Text variant="callout">{n.name}</Text>
                    <Text variant="footnote" tone="secondary">
                      {dayLabel(n.dueDate)}
                    </Text>
                  </View>
                  {n.amount != null ? (
                    <Amount paise={n.amount} variant="callout" />
                  ) : (
                    <Text variant="footnote" tone="tertiary">
                      No amount
                    </Text>
                  )}
                </Pressable>
              ))}
            </Card>
          </>
        ) : null}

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
                const name = cat ? cat.name : 'Uncategorised';
                return (
                  <View key={c.categoryId ?? 'none'} style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <View style={{ flex: 1, flexDirection: 'row', gap: 6 }}>
                        {cat ? (
                          <Text variant="subhead" importantForAccessibility="no" accessibilityElementsHidden>
                            {cat.emoji}
                          </Text>
                        ) : null}
                        <Text variant="subhead" style={{ flex: 1 }}>
                          {name}
                        </Text>
                      </View>
                      <Amount paise={c.amount} variant="subhead" />
                    </View>
                    <ProgressBar
                      value={summary.spent ? c.amount / summary.spent : 0}
                      color={cat?.color}
                      label={`${name}, share of this month's spend`}
                    />
                  </View>
                );
              })}
            </View>
          ) : null}
        </Card>

        {!relay.paired ? (
          // The setup checklist already has this step while it shows.
          money.setup.hidden ? (
            <Banner
              title="Turn on auto-capture"
              line="Bank SMS land here on their own. About 10 minutes to set up."
              onPress={() => router.push('/relay')}
            />
          ) : null
        ) : health.lastError ? (
          <Banner
            tone="danger"
            title="Auto-capture has a problem"
            line="Tap to see what's wrong."
            onPress={() => router.push('/relay')}
          />
        ) : (
          <Text variant="footnote" tone="tertiary">
            {`Auto-capture on · last message ${timeAgo(health.lastMessage)}`}
          </Text>
        )}

        <SectionHeader
          title="Recent"
          action={recent.length ? { label: 'See all', onPress: () => router.push('/activity') } : undefined}
        />
        {recent.length ? (
          <Card style={{ paddingHorizontal: 0, paddingVertical: t.spacing.s1 }}>
            {recent.map((r) => (
              <TxnRow
                key={r.id}
                txn={r}
                category={r.categoryId ? cats.byId.get(r.categoryId) : null}
                account={r.accountId ? accounts.byId.get(r.accountId) : null}
                onPress={open}
              />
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
      </Screen>
      <Fab onPress={() => router.push('/txn/new')} />
    </View>
  );
}

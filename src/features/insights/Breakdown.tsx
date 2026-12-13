import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { todayIST } from '../../core/dates';
import { addMonths } from '../../core/emi/schedule';
import { changePct, monthInsights, yearlyCost } from '../../core/insights/compute';
import { formatINR, spokenINR } from '../../core/money';
import { listObligations } from '../../data/repos/obligations';
import { countsAsSpend, listTxns } from '../../data/repos/transactions';
import { BarList, Columns } from './charts';
import { ForWhomCard } from './ForWhomCard';
import { SkeletonBlock, SkeletonCards } from './Skeleton';
import { useCategories } from '../../hooks/useCategories';
import { useData } from '../../hooks/useData';
import { useUiStore } from '../../state/ui-store';
import { Amount, Card, EmptyState, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthName = (m: string, long = false) => `${MONTHS[Number(m.slice(5, 7)) - 1]}${long ? ` ${m.slice(0, 4)}` : ''}`;

/** Where the money went: the month-by-month breakdown (formerly the Insights tab). */
export function Breakdown() {
  const t = useTheme();
  const thisMonth = todayIST().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const privacy = useUiStore((s) => s.privacyMode);
  const cats = useCategories(true);
  const { data, error, reload } = useData(
    async (ctx) => {
      const [txns, obligations] = await Promise.all([
        listTxns(ctx, { from: `${addMonths(month, -5)}-01`, to: `${month}-31` }),
        listObligations(ctx),
      ]);
      const rows = txns.map((x) => ({ ...x, spend: countsAsSpend(x) }));
      return {
        ins: monthInsights(rows, month),
        subs: obligations.filter((o) => o.type === 'subscription' && o.amount != null),
        any: txns.length > 0,
      };
    },
    [month],
  );

  const switcher = (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
      <Pressable
        onPress={() => setMonth(addMonths(month, -1))}
        accessibilityRole="button"
        accessibilityLabel="Previous month"
        hitSlop={8}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text variant="title2" tone="accent">
          ‹
        </Text>
      </Pressable>
      <Text variant="headline" accessibilityLiveRegion="polite" style={{ minWidth: 76, textAlign: 'center' }}>
        {monthName(month, true)}
      </Text>
      <Pressable
        onPress={() => setMonth(addMonths(month, 1))}
        disabled={month >= thisMonth}
        accessibilityRole="button"
        accessibilityLabel="Next month"
        accessibilityState={{ disabled: month >= thisMonth }}
        hitSlop={8}
        style={{
          minWidth: 44,
          minHeight: 44,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: month >= thisMonth ? 0.3 : 1,
        }}
      >
        <Text variant="title2" tone="accent">
          ›
        </Text>
      </Pressable>
    </View>
  );

  if (error && !data) {
    return (
      <>
        {switcher}
        <EmptyState
          emoji="⚠️"
          title="Could not load the breakdown"
          line="Something went wrong reading your entries on this phone."
          primary={{ label: 'Try again', onPress: reload }}
        />
      </>
    );
  }
  if (!data) {
    return (
      <>
        {switcher}
        <SkeletonCards>
          <Card style={{ gap: t.spacing.s2 }}>
            <View style={{ flexDirection: 'row', gap: t.spacing.s3 }}>
              <SkeletonBlock flex height={44} />
              <SkeletonBlock flex height={44} />
              <SkeletonBlock flex height={44} />
            </View>
          </Card>
          <Card style={{ gap: t.spacing.s2 }}>
            <SkeletonBlock width="40%" height={18} />
            <SkeletonBlock height={120} />
          </Card>
          <Card style={{ gap: t.spacing.s2 }}>
            <SkeletonBlock width="50%" height={18} />
            <SkeletonBlock height={14} />
            <SkeletonBlock width="80%" height={14} />
          </Card>
        </SkeletonCards>
      </>
    );
  }
  const { ins, subs } = data;
  if (!data.any) {
    return (
      <>
        {switcher}
        <EmptyState
          emoji="📊"
          title="Nothing to show yet"
          line="This fills in as entries arrive. Paste a few bank messages to start."
          primary={{ label: 'Paste messages', onPress: () => router.push('/inbox') }}
        />
      </>
    );
  }

  const catName = (k: string) => cats.byId.get(k)?.name ?? 'Uncategorised';
  const catEmoji = (k: string) => cats.byId.get(k)?.emoji;
  const prevTotal = ins.trend[ins.trend.length - 2]?.spent ?? 0;
  const pct = changePct(ins.spent, prevTotal);
  const subsYear = subs.reduce((s, o) => s + yearlyCost(o.amount ?? 0), 0);

  return (
    <>
      {switcher}
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s3 }}>
          {[
            { label: 'Earned', v: ins.earned, tone: 'credit' as const },
            { label: 'Spent', v: ins.spent, tone: 'neutral' as const },
            {
              label: ins.kept >= 0 ? 'Saved' : 'Short',
              v: Math.abs(ins.kept),
              tone: ins.kept >= 0 ? ('credit' as const) : ('neutral' as const),
            },
          ].map((x) => (
            <View
              key={x.label}
              accessible
              accessibilityLabel={`${x.label}, ${privacy ? 'amount hidden' : spokenINR(x.v)}`}
              style={{ flexGrow: 1, flexBasis: 88, gap: 2 }}
            >
              <Text variant="footnote" tone={x.label === 'Short' ? 'danger' : 'secondary'}>
                {x.label}
              </Text>
              <Amount paise={x.v} variant="headline" direction={x.tone} />
            </View>
          ))}
        </View>
        {pct != null ? (
          <Text variant="footnote" tone={pct > 0 ? 'warning' : 'success'}>
            {`Spending ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% on ${monthName(addMonths(month, -1))}`}
          </Text>
        ) : null}
      </Card>

      <SectionHeader title="Last 6 months" />
      <Card>
        <Columns
          items={ins.trend.map((m) => ({ key: m.month, label: monthName(m.month), value: m.spent }))}
          highlight={month}
        />
      </Card>

      {ins.byCategory.length ? (
        <>
          <SectionHeader title="Where it went" />
          <Card>
            <BarList
              items={ins.byCategory.slice(0, 8).map((c) => {
                const p = changePct(c.amount, c.prev);
                return {
                  key: c.key,
                  label: catName(c.key),
                  emoji: catEmoji(c.key),
                  value: c.amount,
                  note: `${c.count} ${c.count === 1 ? 'entry' : 'entries'}${p != null ? ` · ${p > 0 ? '↑' : '↓'} ${Math.abs(p)}% vs last month` : ''}`,
                };
              })}
            />
            {ins.byCategory.length > 8 ? (
              <Text variant="footnote" tone="tertiary">
                {privacy
                  ? `${ins.byCategory.length - 8} more categories`
                  : `${ins.byCategory.length - 8} more categories, ${formatINR(ins.byCategory.slice(8).reduce((s, c) => s + c.amount, 0))} together`}
              </Text>
            ) : null}
          </Card>
        </>
      ) : null}

      <ForWhomCard shares={ins.byWho} />

      {ins.topMerchants.length ? (
        <>
          <SectionHeader title="Top places" />
          <Card>
            <BarList
              items={ins.topMerchants.map((m) => ({
                key: m.key,
                label: m.name,
                value: m.amount,
                note: `${m.count} ${m.count === 1 ? 'time' : 'times'}`,
              }))}
            />
          </Card>
        </>
      ) : null}

      {ins.people.length ? (
        <>
          <SectionHeader title="People" />
          <Card>
            {ins.people.map((p) => (
              <View
                key={p.key}
                accessible
                accessibilityLabel={`${p.name}: you paid ${privacy ? 'hidden' : spokenINR(p.paid)}, got ${privacy ? 'hidden' : spokenINR(p.received)}`}
                style={{
                  flexDirection: 'row',
                  justifyContent: 'space-between',
                  minHeight: 44,
                  alignItems: 'center',
                  gap: t.spacing.s2,
                }}
              >
                <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
                  {p.name}
                </Text>
                <Text variant="footnote" tone="secondary">
                  {privacy ? 'Amounts hidden' : `Paid ${formatINR(p.paid)} · Got ${formatINR(p.received)}`}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="By day of the week" />
      <Card>
        <Columns
          items={ins.weekday.map((v, i) => ({ key: WEEKDAYS[i]!, label: WEEKDAYS[i]!, value: v }))}
          highlight={WEEKDAYS[ins.weekday.indexOf(Math.max(...ins.weekday))]}
          height={80}
          highlightNote="busiest day"
        />
      </Card>

      {subs.length ? (
        <>
          <SectionHeader title="Subscriptions" />
          <Card>
            <Text
              variant="footnote"
              tone="secondary"
              accessibilityLabel={
                privacy ? undefined : `${subs.length} subscriptions cost ${spokenINR(subsYear)} a year`
              }
            >
              {privacy
                ? `${subs.length} subscriptions`
                : `${subs.length} subscriptions cost ${formatINR(subsYear)} a year`}
            </Text>
            <BarList
              items={subs.map((o) => ({
                key: o.id,
                label: o.name,
                value: yearlyCost(o.amount ?? 0),
                note: privacy ? undefined : `${formatINR(o.amount ?? 0)} a month`,
              }))}
            />
          </Card>
        </>
      ) : null}
    </>
  );
}

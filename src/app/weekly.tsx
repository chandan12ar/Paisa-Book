import { router } from 'expo-router';
import { View } from 'react-native';

import { addDays, formatDateShort, todayIST } from '../core/dates';
import { dayLabel } from '../core/format';
import { formatINR } from '../core/money';
import { countNeedsReview, listTxns } from '../data/repos/transactions';
import { emiOverview } from '../data/services/emi';
import { txnTitle } from '../features/txn/TxnRow';
import { weekSummary } from '../features/weekly/summary';
import { useCategories } from '../hooks/useCategories';
import { useData } from '../hooks/useData';
import { useUiStore } from '../state/ui-store';
import { Amount, Banner, Button, Card, ListRow, Screen, SectionHeader, Text } from '../ui/components';
import { categoryIconName, Icon, OBLIGATION_ICON } from '../ui/icons';
import { useTheme } from '../ui/theme';

/** Sunday-evening look back and ahead (CLAUDE.md §11 "Weekly review"). */
export default function Weekly() {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const cats = useCategories();
  const today = todayIST();
  const { data } = useData(
    async (ctx) => {
      const txns = await listTxns(ctx, { from: addDays(today, -13), to: today });
      const [ov, review] = await Promise.all([emiOverview(ctx, today), countNeedsReview(ctx)]);
      return { w: weekSummary(txns, today), ov, review };
    },
    [today],
  );
  if (!data) return <Screen>{null}</Screen>;
  const { w, ov, review } = data;
  const max = Math.max(1, ...w.byDay.map((d) => d.amount));
  const diff = w.spent - w.prevSpent;
  const next7 = ov.upcoming.filter((u) => u.instalment.dueDate <= addDays(today, 7));

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2, marginTop: t.spacing.s2 }}>
        <Icon name="calendar-outline" size={16} tone="secondary" />
        <Text tone="secondary">{`${formatDateShort(w.from)} to ${formatDateShort(w.to)}`}</Text>
      </View>
      <Card>
        <Text variant="footnote" tone="secondary">
          Spent
        </Text>
        <Amount paise={w.spent} variant="largeTitle" />
        <Text variant="footnote" tone={diff > 0 ? 'warning' : 'success'}>
          {w.prevSpent === 0
            ? `${w.count} payments`
            : `${privacy ? '' : `${formatINR(Math.abs(diff))} `}${diff > 0 ? 'more' : 'less'} than the week before · ${w.count} payments`}
        </Text>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: t.spacing.s2,
            height: 96,
            marginTop: t.spacing.s2,
          }}
          accessible
          accessibilityLabel={`Daily spend: ${w.byDay.map((d) => `${dayLabel(d.date)} ${privacy ? 'hidden' : formatINR(d.amount)}`).join(', ')}`}
        >
          {w.byDay.map((d) => (
            <View key={d.date} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View
                style={{
                  width: '70%',
                  height: Math.max(2, (d.amount / max) * 72),
                  borderRadius: 4,
                  backgroundColor: d.amount ? t.colors.primary : t.colors.surface2,
                }}
              />
              <Text variant="caption" tone="tertiary">
                {dayLabel(d.date).slice(0, 3)}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      {w.byCategory.length ? (
        <>
          <SectionHeader title="Where it went" />
          <Card>
            {w.byCategory.slice(0, 5).map((c) => {
              const cat = c.categoryId ? cats.byId.get(c.categoryId) : undefined;
              return (
                <ListRow
                  key={c.categoryId ?? 'none'}
                  title={cat ? cat.name : 'Uncategorised'}
                  icon={categoryIconName(cat ?? null)}
                  iconColor={cat?.color ?? t.colors.text3}
                  right={<Amount paise={c.amount} />}
                />
              );
            })}
            {w.biggest ? (
              <Text variant="footnote" tone="secondary">
                {`Biggest: ${txnTitle(w.biggest, w.biggest.categoryId ? cats.byId.get(w.biggest.categoryId) : null)}${privacy ? '' : `, ${formatINR(w.biggest.amount)}`}`}
              </Text>
            ) : null}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Coming up" />
      <Card>
        {next7.length ? (
          next7.map((u) => (
            <ListRow
              key={u.instalment.id}
              title={u.obligation.name}
              icon={OBLIGATION_ICON[u.obligation.type] ?? 'receipt'}
              subtitle={dayLabel(u.instalment.dueDate)}
              right={<Amount paise={u.instalment.amount ?? u.obligation.amount ?? 0} />}
            />
          ))
        ) : (
          <Text tone="secondary">No EMIs or bills in the next 7 days.</Text>
        )}
        {ov.needs.some((n) => n.status === 'short') ? (
          <Text tone="warning">{`Top up needed: ${ov.needs
            .filter((n) => n.status === 'short')
            .map((n) => `${n.label}${privacy ? '' : ` ${formatINR(n.short)}`}`)
            .join(', ')}`}</Text>
        ) : null}
      </Card>

      {review ? (
        <Banner
          tone="warn"
          title={`${review} to check`}
          line="Clear them in a minute so next week's numbers are right."
          onPress={() => router.push('/review')}
        />
      ) : null}
      <Button label="See all activity" kind="secondary" onPress={() => router.push('/activity')} />
    </Screen>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';

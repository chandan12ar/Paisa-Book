/** Trends: 12 months of spent vs earned (tap a month to open it), the month day by day, and by weekday. */
import { View } from 'react-native';

import { formatDateShort, monthLabel } from '../../../core/dates';
import { averageOfActive, elapsedDays } from '../../../core/intelligence/review';
import { useSelectedMonth } from '../../../state/month-store';
import { useUiStore } from '../../../state/ui-store';
import { Columns } from '../../../ui/charts';
import { Card, Text } from '../../../ui/components';
import { CategoryIcon } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { makeFmt } from '../fmt';
import type { IntelligenceData } from '../load';
import { IconHeader, SectionTitle } from '../parts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export function Trends({ data: d }: { data: IntelligenceData }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const f = makeFmt(privacy);
  const { setMonth } = useSelectedMonth();
  const trend = d.ins.trend;
  const avg = averageOfActive(trend.map((m) => m.spent));
  const totalSpent = trend.reduce((s, m) => s + m.spent, 0);
  const totalEarned = trend.reduce((s, m) => s + m.earned, 0);
  const days = Math.max(1, elapsedDays(d.month, d.today));
  const dayAvg = Math.round(d.ins.spent / days);
  const today = d.isCurrent ? Number(d.today.slice(8, 10)) : null;
  const abbr = monthLabel(d.month, 'abbr');
  const busiest = d.ins.weekday.indexOf(Math.max(...d.ins.weekday));
  const big = d.ins.biggest;
  const bigCat = big?.categoryId ? d.categories.find((c) => c.id === big.categoryId) : null;
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle
        title="Your last 12 months"
        line={`To ${monthLabel(d.month)}. Tap a month to open it everywhere in the app.`}
      />
      <Card style={{ gap: t.spacing.s3 }}>
        <Text variant="headline">Spent and earned each month</Text>
        <Columns
          items={trend.map((m) => ({
            key: m.month,
            label: monthLabel(m.month, 'abbr'),
            longLabel: monthLabel(m.month),
            values: [m.spent, m.earned],
            highlight: m.month === d.month,
          }))}
          series={[
            { key: 'spent', label: 'Spent', color: t.colors.series[0]! },
            { key: 'earned', label: 'Earned', color: t.colors.series[2]! },
          ]}
          average={avg}
          averageLabel="Average spent"
          onPressItem={(m) => setMonth(m)}
        />
        <View
          accessible
          accessibilityLabel={`Over 12 months: spent ${f.spoken(totalSpent)}, earned ${f.spoken(totalEarned)}, average spent ${f.spoken(avg)} a month`}
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s3 }}
        >
          <Stat label="12-month spent" value={f.fmt(totalSpent)} />
          <Stat label="12-month earned" value={f.fmt(totalEarned)} />
          <Stat label="Average spent" value={f.fmt(avg)} note="dashed line" />
        </View>
      </Card>

      <IconHeader icon="calendar-clear" title={`Day by day in ${monthLabel(d.month)}`} />
      <Card style={{ gap: t.spacing.s2 }}>
        <Columns
          items={d.ins.byDay.map((v, i) => {
            const day = i + 1;
            return {
              key: String(day),
              label: day === 1 || day % 5 === 0 ? String(day) : '',
              longLabel: `${day} ${abbr}`,
              values: [v],
              highlight: today === day,
            };
          })}
          series={[{ key: 'spent', label: 'Spent', color: t.colors.series[0]! }]}
          average={dayAvg}
          averageLabel="Daily average"
          height={120}
          emptyLabel="No spending this month"
        />
        <Text
          variant="caption"
          tone="tertiary"
          accessibilityLabel={`Daily average ${f.spoken(dayAvg)} over ${days} days`}
        >
          {`Daily average ${f.fmt(dayAvg)} over ${days} ${days === 1 ? 'day' : 'days'} (dashed line).`}
        </Text>
      </Card>

      <IconHeader icon="stats-chart" title="By day of the week" />
      <Card style={{ gap: t.spacing.s2 }}>
        <Columns
          items={d.ins.weekday.map((v, i) => ({
            key: WEEKDAYS[i]!,
            label: WEEKDAYS[i]!,
            longLabel: WEEKDAYS_LONG[i],
            values: [v],
            highlight: d.ins.spent > 0 && i === busiest,
          }))}
          series={[{ key: 'spent', label: 'Spent', color: t.colors.series[0]! }]}
          height={100}
          emptyLabel="No spending this month"
        />
        {d.ins.spent > 0 ? (
          <Text variant="caption" tone="tertiary">
            {`${WEEKDAYS_LONG[busiest]}s cost the most this month.`}
          </Text>
        ) : null}
      </Card>

      {big ? (
        <>
          <IconHeader icon="trophy" title="Biggest single payment" />
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
            <CategoryIcon category={bigCat ?? null} size={40} />
            <View
              accessible
              accessibilityLabel={`Biggest single payment: ${big.merchantName ?? 'a payment'} on ${formatDateShort(big.date)}, ${f.spokenAmount(big.amount)}`}
              style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="subhead" numberOfLines={1}>
                  {big.merchantName ?? 'A payment'}
                </Text>
                <Text variant="caption" tone="secondary">
                  {`${formatDateShort(big.date)}${bigCat ? ` · ${bigCat.name}` : ''}`}
                </Text>
              </View>
              <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
                {f.fmt(big.amount)}
              </Text>
            </View>
          </Card>
        </>
      ) : null}
    </View>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 90, gap: 2 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="subhead" style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
      {note ? (
        <Text variant="caption" tone="tertiary">
          {note}
        </Text>
      ) : null}
    </View>
  );
}

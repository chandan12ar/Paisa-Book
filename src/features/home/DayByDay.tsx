import { useMemo } from 'react';

import { addDays, monthLabel } from '../../core/dates';
import { dayLabel } from '../../core/format';
import { formatINR, MASKED_AMOUNT } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Columns, type ColumnItem } from '../../ui/charts';
import { Card, SectionHeader, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const LABELLED_DAYS = new Set([1, 8, 15, 22, 29]);

/** "Day by day": a column per day of the month with a dashed line at the average so far. */
export function DayByDay({
  month,
  daily,
  average,
  todayDay,
}: {
  month: string;
  /** Spend per day, index 0 = the 1st, in paise. */
  daily: number[];
  /** Average per day so far (spent ÷ days elapsed), in paise. */
  average: number;
  /** Today's day number when the month is this month, else null. */
  todayDay: number | null;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const items = useMemo<ColumnItem[]>(
    () =>
      daily.map((v, i) => {
        const day = i + 1;
        const date = addDays(`${month}-01`, i);
        return {
          key: date,
          label: LABELLED_DAYS.has(day) ? String(day) : '',
          longLabel: dayLabel(date),
          values: [v],
          highlight: todayDay === day,
        };
      }),
    [daily, month, todayDay],
  );
  const name = monthLabel(month, 'long').split(' ')[0]!;
  return (
    <>
      <SectionHeader title="Day by day" />
      <Card style={{ gap: t.spacing.s2 }}>
        <Text variant="headline" accessibilityRole="header">{`What you spent each day in ${name}`}</Text>
        {average > 0 ? (
          <Text variant="footnote" tone="secondary">
            {`Dashed line: ${privacy ? MASKED_AMOUNT : formatINR(average)} a day on average${todayDay ? ' so far' : ''}`}
          </Text>
        ) : null}
        <Columns
          items={items}
          series={[{ key: 'spent', label: 'Spent', color: t.colors.series[0]! }]}
          height={130}
          average={average}
          averageLabel="Average a day"
          emptyLabel={`Nothing spent in ${name}`}
          floatLabels
        />
      </Card>
    </>
  );
}

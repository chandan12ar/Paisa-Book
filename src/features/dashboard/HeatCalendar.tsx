import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { calendarWeeks, heatLevels, type HeatLevel } from '../../core/dashboard';
import { formatINRCompact, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Eyebrow, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * Daily spending as a calendar: each day coloured by how much went out (a gold-to-purple ramp), the amount
 * written on busier days, today outlined. Tapping a day selects it; the screen shows that day's entries.
 */
export function HeatCalendar({
  month,
  daily,
  todayDay,
  selected,
  onSelect,
}: {
  month: string;
  /** Spend per day, index 0 = the 1st. */
  daily: readonly number[];
  /** Today's day number when the month is the current one. */
  todayDay: number | null;
  selected: number | null;
  onSelect: (day: number | null) => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const weeks = useMemo(() => calendarWeeks(month), [month]);
  const levels = useMemo(() => heatLevels(daily), [daily]);
  const heat = t.colors.heat;
  const onHeat = t.colors.onHeat;

  return (
    <View
      style={{
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r4,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.s4,
        gap: t.spacing.s2,
      }}
    >
      <Eyebrow right={<Legend />}>Daily spending</Eyebrow>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {WEEKDAYS.map((d, i) => (
          <Text key={i} variant="caption" tone="tertiary" style={{ flex: 1, textAlign: 'center', fontSize: 11 }}>
            {d}
          </Text>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} style={{ flexDirection: 'row', gap: 4 }}>
          {week.map((day, di) => {
            if (day == null) return <View key={di} style={{ flex: 1, aspectRatio: 1 }} />;
            const amount = daily[day - 1] ?? 0;
            const level = levels[day - 1] ?? 0;
            const future = todayDay != null && day > todayDay;
            const isToday = todayDay === day;
            const isSel = selected === day;
            const showAmount = !privacy && level >= 2;
            return (
              <Pressable
                key={di}
                testID={`heat-day-${day}`}
                disabled={future}
                onPress={() => onSelect(isSel ? null : day)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel, disabled: future }}
                accessibilityLabel={`${DAY_NAMES[di]} ${day}${isToday ? ', today' : ''}, ${
                  amount > 0 ? `spent ${privacy ? 'hidden' : spokenINR(amount)}` : 'nothing spent'
                }`}
                style={{
                  flex: 1,
                  aspectRatio: 1,
                  borderRadius: 8,
                  backgroundColor: heat[level],
                  borderWidth: isSel || isToday ? 2 : 0,
                  borderColor: isSel ? t.colors.text : t.colors.gold,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: future ? 0.4 : 1,
                }}
              >
                <Text
                  variant="caption"
                  style={{
                    fontSize: 11,
                    lineHeight: 13,
                    fontWeight: isToday ? '700' : '500',
                    color: onHeat[level],
                  }}
                >
                  {day}
                </Text>
                {showAmount ? (
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.7}
                    style={{
                      fontSize: 8,
                      lineHeight: 10,
                      fontWeight: '600',
                      color: onHeat[level],
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {formatINRCompact(amount).replace('₹', '')}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Legend() {
  const t = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
      accessible
      accessibilityLabel="From less, in gold, to more, in purple"
    >
      <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
        Less
      </Text>
      {([0, 1, 2, 3, 4] as HeatLevel[]).map((l) => (
        <View
          key={l}
          style={{
            width: 10,
            height: 10,
            borderRadius: 3,
            backgroundColor: t.colors.heat[l],
          }}
        />
      ))}
      <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
        More
      </Text>
    </View>
  );
}

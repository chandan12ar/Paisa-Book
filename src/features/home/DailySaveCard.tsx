import { Alert, Image, Pressable, View } from 'react-native';

import { todayIST } from '../../core/dates';
import {
  bestStreak,
  currentStreak,
  lastDays,
  lineFor,
  savedInMonth,
  type DailySave,
} from '../../core/habits/daily-save';
import { formatINR, MASKED_AMOUNT } from '../../core/money';
import { appCtx } from '../../data/app-ctx';
import { saveForDay, setDailyTarget } from '../../data/services/daily-save';
import { notifyDataChanged } from '../../state/data-store';
import { showToast } from '../../state/toast-store';
import { useUiStore } from '../../state/ui-store';
import { Gradient, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import { askAmount } from '../money/askAmount';

// The app's coin mark (assets/brand/coin-plain.svg, rendered).
const COIN = require('../../../assets/images/splash-icon.png') as number;

const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

function dow(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return DOW[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]!;
}

/** "Save a little every day": tick today off, keep the streak going, see the week at a glance. */
export function DailySaveCard({ data }: { data: DailySave }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const today = todayIST();
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const savedToday = data.days[today] ?? 0;
  const streak = currentStreak(data.days, today);
  const best = bestStreak(data.days);
  const week = lastDays(data.days, today, 7);
  const month = savedInMonth(data.days, today.slice(0, 7));
  const dark = t.scheme === 'dark';

  const run = (work: Promise<unknown>, done: string) =>
    void work
      .then(() => {
        notifyDataChanged();
        showToast(done);
      })
      .catch(() => showToast('Could not save that'));

  const saveToday = () =>
    run(saveForDay(appCtx(), today, data.target, today), `Saved ${formatINR(data.target)} today. Keep it going`);

  const changeToday = () =>
    Alert.alert(`Saved ${money(savedToday)} today`, 'Change the amount or take today off.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Undo today',
        style: 'destructive',
        onPress: () => run(saveForDay(appCtx(), today, 0, today), 'Today cleared'),
      },
      {
        text: 'Change amount',
        onPress: () =>
          askAmount(
            'Saved today',
            'How much did you put aside today?',
            (p) => run(saveForDay(appCtx(), today, p, today), 'Saved'),
            [],
            String(Math.round(savedToday / 100)),
          ),
      },
    ]);

  const changeTarget = () =>
    askAmount(
      'Daily saving target',
      'How much do you want to put aside each day?',
      (p) => run(setDailyTarget(appCtx(), p), 'Daily target saved'),
      [],
      String(Math.round(data.target / 100)),
    );

  const ink = dark ? '#FFF7E0' : '#2A1B00';
  const soft = dark ? 'rgba(255,247,224,0.78)' : 'rgba(42,27,0,0.72)';

  return (
    <View
      testID="daily-save"
      style={{
        borderRadius: t.radius.r4,
        overflow: 'hidden',
        padding: t.spacing.s4,
        gap: t.spacing.s3,
        backgroundColor: t.colors.goldSoft,
      }}
    >
      <Gradient colors={dark ? ['#3A2A0C', '#2B1F55'] : ['#FFF3CF', '#F3E8FF']} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <Image
          source={COIN}
          style={{ width: 44, height: 44 }}
          accessibilityIgnoresInvertColors
          accessible={false}
        />
        <View style={{ flex: 1 }}>
          <Text variant="headline" style={{ color: ink }}>
            Save a little every day
          </Text>
          <Text variant="footnote" style={{ color: soft }} numberOfLines={2}>
            {lineFor(today)}
          </Text>
        </View>
        <View
          testID="daily-save-streak"
          accessibilityLabel={`${streak} day streak`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            paddingHorizontal: t.spacing.s2,
            paddingVertical: 4,
            borderRadius: 999,
            backgroundColor: dark ? 'rgba(245,197,66,0.18)' : 'rgba(224,168,46,0.22)',
          }}
        >
          <Icon name="flame" size={16} color={dark ? t.colors.gold : '#B45309'} />
          <Text variant="subhead" style={{ fontWeight: '700', color: ink, fontVariant: ['tabular-nums'] }}>
            {streak}
          </Text>
        </View>
      </View>

      <View
        style={{ flexDirection: 'row', justifyContent: 'space-between' }}
        accessibilityLabel={`Last 7 days: saved on ${week.filter((d) => d.amount > 0).length}`}
      >
        {week.map((d) => {
          const done = d.amount > 0;
          const isToday = d.date === today;
          return (
            <View key={d.date} style={{ alignItems: 'center', gap: 4 }}>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: done ? t.colors.gold : dark ? 'rgba(255,255,255,0.08)' : 'rgba(42,27,0,0.06)',
                  borderWidth: isToday ? 2 : 0,
                  borderColor: dark ? '#B39BFF' : '#6D28D9',
                }}
              >
                {done ? <Icon name="checkmark" size={16} color={t.colors.onGold} /> : null}
              </View>
              <Text variant="caption" style={{ color: soft, fontWeight: isToday ? '700' : '400' }}>
                {dow(d.date)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
        <Pressable
          testID="daily-save-target"
          onPress={changeTarget}
          accessibilityRole="button"
          accessibilityLabel={`${money(month)} saved this month, best streak ${best} days. Change the daily target`}
          style={{ flex: 1 }}
        >
          <Text variant="subhead" style={{ color: ink, fontWeight: '700', fontVariant: ['tabular-nums'] }}>
            {`${money(month)} this month`}
          </Text>
          <Text variant="caption" style={{ color: soft }}>
            {`Best ${best} ${best === 1 ? 'day' : 'days'} · target ${money(data.target)}/day`}
          </Text>
        </Pressable>
        <Pressable
          testID="daily-save-button"
          onPress={savedToday > 0 ? changeToday : saveToday}
          accessibilityRole="button"
          accessibilityLabel={
            savedToday > 0 ? `Saved ${money(savedToday)} today. Change` : `I saved ${money(data.target)} today`
          }
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: t.spacing.s4,
            minHeight: 44,
            borderRadius: 999,
            backgroundColor: savedToday > 0 ? 'transparent' : t.colors.gold,
            borderWidth: savedToday > 0 ? 1.5 : 0,
            borderColor: t.colors.gold,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Icon
            name={savedToday > 0 ? 'checkmark-circle' : 'add-circle'}
            size={18}
            color={savedToday > 0 ? (dark ? t.colors.gold : '#8A5F00') : t.colors.onGold}
          />
          <Text variant="subhead" style={{ fontWeight: '700', color: savedToday > 0 ? ink : t.colors.onGold }}>
            {savedToday > 0 ? `Saved ${money(savedToday)}` : `Saved ${money(data.target)} today`}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

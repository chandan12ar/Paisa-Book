import { View } from 'react-native';

import { monthLabel } from '../../core/dates';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Amount, Card, ProgressBar, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import type { HomeMonth } from './summary';

export interface HeroBudget {
  total: number;
  spent: number;
  carried: number;
}

/**
 * The one hero number on Home: what was spent in the month on screen, how that compares with the month
 * before, and three small stats (received, left, entries). A budget bar shows when the month has a budget.
 */
export function HomeHero({
  view,
  left,
  leftNote,
  budget,
}: {
  view: HomeMonth;
  /** received − spent − EMIs paid − dues still to come (this month only), in paise. */
  left: number;
  /** Short note on what "Left" already takes off, for VoiceOver. */
  leftNote: string;
  budget: HeroBudget | null;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const name = monthLabel(view.month, 'long').split(' ')[0]!;
  const prevName = monthLabel(view.prevMonth, 'long').split(' ')[0]!;
  const spoken = (p: number) => (privacy ? 'amount hidden' : spokenINR(p));
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));

  const d = view.delta;
  const vsWhat = view.compare === 'same_days' ? `the same days of ${prevName}` : prevName;
  const deltaTone =
    !d || d.direction === 'same' ? 'secondary' : d.direction === 'down' ? 'success' : d.pct > 25 ? 'danger' : 'warning';
  const deltaColor =
    deltaTone === 'success'
      ? t.colors.success
      : deltaTone === 'danger'
        ? t.colors.danger
        : deltaTone === 'warning'
          ? t.colors.warning
          : t.colors.text2;
  const deltaText = d
    ? d.direction === 'same'
      ? `Same as ${vsWhat}`
      : `${d.pct > 999 ? '999+' : d.pct}% vs ${vsWhat}`
    : null;
  const deltaSpoken = d
    ? d.direction === 'same'
      ? `About the same as ${vsWhat}`
      : `${d.pct} percent ${d.direction === 'up' ? 'more' : 'less'} than ${vsWhat}`
    : null;

  return (
    <Card style={{ gap: t.spacing.s3 }}>
      <View
        accessible
        accessibilityLabel={`Spent in ${monthLabel(view.month)}, ${spoken(view.spent)}${deltaSpoken ? `. ${deltaSpoken}` : ''}`}
        style={{ gap: t.spacing.s1 }}
      >
        <Text variant="subhead" tone="secondary">{`Spent in ${name}`}</Text>
        <Amount paise={view.spent} variant="largeTitle" />
        {deltaText ? (
          <View
            testID="home-delta"
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: t.spacing.s2,
              paddingVertical: 3,
              borderRadius: t.radius.pill,
              backgroundColor: `${deltaColor}22`,
            }}
          >
            {d && d.direction !== 'same' ? (
              <Icon name={d.direction === 'up' ? 'arrow-up' : 'arrow-down'} size={13} color={deltaColor} />
            ) : null}
            <Text variant="footnote" style={{ color: deltaColor, fontWeight: '600' }}>
              {deltaText}
            </Text>
          </View>
        ) : view.spent > 0 ? (
          <Text variant="footnote" tone="tertiary">{`Nothing recorded in ${prevName} to compare with`}</Text>
        ) : null}
      </View>

      {budget ? (
        <View style={{ gap: 6 }}>
          <ProgressBar
            value={budget.total > 0 ? budget.spent / budget.total : 0}
            color={
              budget.spent > budget.total
                ? t.colors.danger
                : budget.spent > budget.total * 0.8
                  ? t.colors.warning
                  : t.colors.success
            }
            label={`${Math.round((budget.spent / Math.max(1, budget.total)) * 100)} percent of ${name}'s budget used`}
          />
          <Text variant="footnote" tone={budget.spent > budget.total ? 'danger' : 'secondary'}>
            {privacy
              ? 'Budget amounts hidden'
              : `${formatINR(budget.spent)} of ${formatINR(budget.total)} budget${budget.carried ? ` (includes ${formatINR(budget.carried)} carried over)` : ''}`}
          </Text>
        </View>
      ) : null}

      <View
        style={{
          flexDirection: 'row',
          borderTopWidth: 1,
          borderTopColor: t.colors.border,
          paddingTop: t.spacing.s3,
        }}
      >
        <Stat
          label="Received"
          value={money(view.received)}
          tone={view.received > 0 ? 'success' : 'primary'}
          a11y={`Received, ${spoken(view.received)}`}
        />
        <Divider />
        <Stat
          label="Left"
          value={money(left)}
          tone={left < 0 ? 'danger' : 'primary'}
          a11y={`Left, ${left < 0 ? 'short by ' : ''}${spoken(Math.abs(left))}. ${leftNote}`}
        />
        <Divider />
        <Stat
          label="Entries"
          value={String(view.count)}
          tone="primary"
          a11y={`${view.count} ${view.count === 1 ? 'entry' : 'entries'}`}
        />
      </View>
    </Card>
  );
}

function Divider() {
  const t = useTheme();
  return <View style={{ width: 1, backgroundColor: t.colors.border, marginHorizontal: t.spacing.s2 }} />;
}

function Stat({
  label,
  value,
  tone,
  a11y,
}: {
  label: string;
  value: string;
  tone: 'primary' | 'success' | 'danger';
  a11y: string;
}) {
  return (
    <View accessible accessibilityLabel={a11y} style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text
        variant="headline"
        tone={tone}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {value}
      </Text>
    </View>
  );
}

import { Pressable, View } from 'react-native';

import type { BudgetPace } from '../../core/dashboard';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Eyebrow, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/**
 * The month's budget at a glance: Total, Spent and Left, a bar of the share used with a marker where even
 * spending would be today, and the pace (per day so far, where the month is heading). Tap to edit.
 * Without a budget it shows the spend and an invitation to set one.
 */
export function BudgetCard({
  total,
  spent,
  pace,
  showPace,
  onEdit,
}: {
  total: number | null;
  spent: number;
  pace: BudgetPace;
  /** The marker and the projection only make sense while the month is running. */
  showPace: boolean;
  onEdit: () => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const spoken = (p: number) => (privacy ? 'hidden' : spokenINR(p));
  const has = total != null && total > 0;
  const left = has ? total - spent : null;
  const used = pace.usedShare ?? 0;
  const barColor =
    pace.status === 'over' ? t.colors.danger : pace.status === 'ahead' ? t.colors.warning : t.colors.primary;
  const pct = Math.round(used * 100);

  const label = has
    ? `Budget ${spoken(total)}, spent ${spoken(spent)}, ${left! >= 0 ? `${spoken(left!)} left` : `${spoken(-left!)} over`}, ${pct} percent used. Edit budget`
    : 'No budget set. Set a monthly budget';

  return (
    <Pressable
      onPress={onEdit}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        backgroundColor: t.colors.surface,
        borderRadius: t.radius.r4,
        borderWidth: 1,
        borderColor: t.colors.border,
        padding: t.spacing.s4,
        gap: t.spacing.s3,
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <Eyebrow right={<Icon name="create-outline" size={16} tone="tertiary" />}>Monthly budget</Eyebrow>
      {has ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Figure label="Total" value={money(total)} />
            <Figure label="Spent" value={money(spent)} />
            <Figure
              label={left! >= 0 ? 'Left' : 'Over'}
              value={money(Math.abs(left!))}
              color={left! >= 0 ? t.colors.success : t.colors.danger}
              align="flex-end"
            />
          </View>
          <View style={{ gap: 6 }}>
            <View
              style={{ height: 10, borderRadius: 5, backgroundColor: t.colors.surface3, overflow: 'hidden' }}
              testID="budget-bar"
            >
              <View
                style={{
                  width: `${Math.min(100, Math.max(0, used * 100))}%`,
                  height: '100%',
                  borderRadius: 5,
                  backgroundColor: barColor,
                }}
              />
            </View>
            {showPace ? (
              <View
                testID="budget-even-marker"
                style={{
                  position: 'absolute',
                  left: `${pace.evenShare * 100}%`,
                  top: -3,
                  width: 2,
                  height: 16,
                  marginLeft: -1,
                  borderRadius: 1,
                  backgroundColor: t.colors.text,
                }}
              />
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
                {`${pct}% used`}
              </Text>
              {showPace ? (
                <Text variant="caption" tone="tertiary">
                  {`Even pace ${Math.round(pace.evenShare * 100)}%`}
                </Text>
              ) : null}
            </View>
          </View>
        </>
      ) : (
        <View style={{ gap: 2 }}>
          <Text variant="title2" style={{ fontVariant: ['tabular-nums'] }}>
            {money(spent)}
          </Text>
          <Text variant="footnote" tone="accent">
            Set a monthly budget
          </Text>
        </View>
      )}
      {showPace ? (
        <View
          style={{
            flexDirection: 'row',
            borderTopWidth: 1,
            borderTopColor: t.colors.border,
            paddingTop: t.spacing.s3,
          }}
        >
          <Figure label="Per day so far" value={money(pace.perDay)} small />
          <Figure
            label="On pace for"
            value={money(pace.projected)}
            small
            color={has && pace.projected > total ? t.colors.danger : undefined}
          />
          {pace.perDayLeft != null ? <Figure label="Per day left" value={money(pace.perDayLeft)} small /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

function Figure({
  label,
  value,
  color,
  align = 'flex-start',
  small,
}: {
  label: string;
  value: string;
  color?: string;
  align?: 'flex-start' | 'flex-end';
  small?: boolean;
}) {
  return (
    <View style={{ flex: 1, alignItems: align, gap: 2 }}>
      <Text variant="caption" tone="tertiary" numberOfLines={1}>
        {label}
      </Text>
      <Text
        variant={small ? 'subhead' : 'headline'}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
        style={{
          fontWeight: '700',
          fontVariant: ['tabular-nums'],
          ...(small ? {} : { fontSize: 19, lineHeight: 24 }),
          ...(color ? { color } : {}),
        }}
      >
        {value}
      </Text>
    </View>
  );
}

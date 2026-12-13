import { Pressable, View } from 'react-native';

import type { BudgetPace } from '../../core/dashboard';
import { formatINR, formatINRCompact, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Eyebrow, Gradient, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/**
 * The month's budget at a glance: Total, Spent and Left, a bar of the share used with a marker where even
 * spending would be today, and the pace (per day so far, where the month is heading). Tap to edit.
 * Without a budget it shows the spend and an invitation to set one. Drawn as the purple hero card with gold
 * accents, so its text is light on the gradient.
 */
const ON_HERO = '#FFFFFF';
const ON_HERO_SOFT = 'rgba(255,255,255,0.78)';
const GOOD = '#A7F3C9';
const BAD = '#FFC2C2';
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
  // Three figures share a row: from ₹10 lakh up they switch to the short form (₹12.5L) so nothing is cut.
  const money = (p: number) =>
    privacy ? MASKED_AMOUNT : Math.abs(p) >= 10_00_000_00 ? formatINRCompact(p) : formatINR(p);
  const spoken = (p: number) => (privacy ? 'hidden' : spokenINR(p));
  const has = total != null && total > 0;
  const left = has ? total - spent : null;
  const used = pace.usedShare ?? 0;
  const gold = t.scheme === 'dark' ? t.colors.gold : '#F5C542';
  const barColor = pace.status === 'over' ? '#FF8A8A' : pace.status === 'ahead' ? '#FFB86B' : gold;
  const pct = Math.round(used * 100);

  const label = has
    ? `Budget ${spoken(total)}, spent ${spoken(spent)}, ${left! >= 0 ? `${spoken(left!)} left` : `${spoken(-left!)} over`}, ${pct} percent used. Edit budget`
    : 'No budget set. Set a monthly budget';

  return (
    <Pressable
      onPress={onEdit}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="budget-card"
      style={({ pressed }) => ({
        borderRadius: t.radius.r4,
        overflow: 'hidden',
        padding: t.spacing.s4,
        gap: t.spacing.s3,
        backgroundColor: t.colors.hero[1],
        boxShadow: '0 10px 28px rgba(76,29,149,0.28)',
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <Gradient colors={t.colors.hero} />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          right: -40,
          top: -40,
          width: 140,
          height: 140,
          borderRadius: 70,
          borderWidth: 14,
          borderColor: 'rgba(245,197,66,0.22)',
        }}
      />
      <Eyebrow
        color={ON_HERO_SOFT}
        right={
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              backgroundColor: 'rgba(255,255,255,0.16)',
              borderRadius: 999,
              paddingHorizontal: 10,
              paddingVertical: 4,
            }}
          >
            <Icon name="create-outline" size={13} color={ON_HERO} />
            <Text variant="caption" style={{ color: ON_HERO, fontWeight: '600' }}>
              {has ? 'Edit' : 'Set'}
            </Text>
          </View>
        }
      >
        Monthly budget
      </Eyebrow>
      {has ? (
        <>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Figure label="Total" value={money(total)} />
            <Figure label="Spent" value={money(spent)} />
            <Figure
              label={left! >= 0 ? 'Left' : 'Over'}
              value={money(Math.abs(left!))}
              color={left! >= 0 ? GOOD : BAD}
              align="flex-end"
            />
          </View>
          <View style={{ gap: 6 }}>
            <View
              style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}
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
                  backgroundColor: ON_HERO,
                }}
              />
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" style={{ color: ON_HERO, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
                {`${pct}% used`}
              </Text>
              {showPace ? (
                <Text variant="caption" style={{ color: ON_HERO_SOFT }}>
                  {`Even pace ${Math.round(pace.evenShare * 100)}%`}
                </Text>
              ) : null}
            </View>
          </View>
        </>
      ) : (
        <View style={{ gap: 2 }}>
          <Text variant="caption" style={{ color: ON_HERO_SOFT }}>
            Spent this month
          </Text>
          <Text variant="title1" style={{ color: ON_HERO, fontVariant: ['tabular-nums'] }}>
            {money(spent)}
          </Text>
          <View
            style={{
              alignSelf: 'flex-start',
              marginTop: t.spacing.s2,
              backgroundColor: gold,
              borderRadius: 999,
              paddingHorizontal: t.spacing.s4,
              paddingVertical: t.spacing.s2,
            }}
          >
            <Text variant="subhead" style={{ color: t.colors.onGold, fontWeight: '700' }}>
              Set a monthly budget
            </Text>
          </View>
        </View>
      )}
      {showPace ? (
        <View
          style={{
            flexDirection: 'row',
            borderTopWidth: 1,
            borderTopColor: 'rgba(255,255,255,0.2)',
            paddingTop: t.spacing.s3,
          }}
        >
          <Figure label="Per day so far" value={money(pace.perDay)} small />
          <Figure
            label="On pace for"
            value={money(pace.projected)}
            small
            color={has && pace.projected > total ? BAD : undefined}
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
      <Text variant="caption" numberOfLines={1} style={{ color: ON_HERO_SOFT }}>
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
          color: color ?? ON_HERO,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

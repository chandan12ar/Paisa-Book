import { Pressable, View } from 'react-native';

import type { InsightCard } from '../../core/dashboard';
import { formatDateShort } from '../../core/dates';
import { formatINR, MASKED_AMOUNT } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Eyebrow, Text } from '../../ui/components';
import { IconTile, type IconName } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

interface Tile {
  key: string;
  icon: IconName;
  color: string;
  label: string;
  value: string;
  sub: string;
  onPress?: () => void;
}

/** The month's facts as a two-column grid of small cards: an icon, a label, one figure and one short line. */
export function InsightGrid({
  cards,
  onOpenTxn,
  onOpenDay,
}: {
  cards: InsightCard[];
  onOpenTxn: (id: string) => void;
  onOpenDay: (date: string) => void;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const s = t.colors.series;
  const tiles: Tile[] = cards.map((c): Tile => {
    switch (c.kind) {
      case 'biggest':
        return {
          key: 'biggest',
          icon: 'trophy',
          color: s[1]!,
          label: 'Biggest expense',
          value: money(c.amount),
          sub: [c.label, formatDateShort(c.date)].filter(Boolean).join(' · '),
          onPress: () => onOpenTxn(c.id),
        };
      case 'top_day':
        return {
          key: 'top_day',
          icon: 'flame',
          color: s[7]!,
          label: 'Costliest day',
          value: money(c.amount),
          sub: `${formatDateShort(c.date)} · ${c.count} ${c.count === 1 ? 'entry' : 'entries'}`,
          onPress: () => onOpenDay(c.date),
        };
      case 'group':
        return {
          key: `group-${c.key}`,
          icon: c.key === 'food' ? 'restaurant' : 'hardware-chip',
          color: c.key === 'food' ? s[3]! : s[6]!,
          label: c.title,
          value: money(c.amount),
          sub: `${Math.round(c.share * 100)}% of spend · ${c.count}×`,
        };
      case 'week': {
        const up = c.pct != null && c.pct > 0;
        return {
          key: 'week',
          icon: up ? 'trending-up' : 'trending-down',
          color: up ? t.colors.warning : t.colors.success,
          label: 'This week',
          value: money(c.thisWeek),
          sub:
            c.pct == null
              ? 'Nothing last week'
              : `${c.pct > 0 ? '↑' : c.pct < 0 ? '↓' : ''}${Math.abs(c.pct)}% vs last week`,
        };
      }
      case 'no_spend':
        return {
          key: 'no_spend',
          icon: 'leaf',
          color: s[5]!,
          label: 'No-spend days',
          value: `${c.days} ${c.days === 1 ? 'day' : 'days'}`,
          sub: c.streak > 1 ? `${c.streak} in a row now` : c.streak === 1 ? 'Today so far' : 'Keep it going',
        };
      case 'repeated':
        return {
          key: 'repeated',
          icon: 'repeat',
          color: s[0]!,
          label: 'Most repeated',
          value: c.label,
          sub: `${c.count}× · ${money(c.amount)}`,
        };
    }
  });
  if (!tiles.length) return null;
  return (
    <View style={{ gap: t.spacing.s2 }}>
      <Eyebrow>Insights</Eyebrow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s2 }}>
        {tiles.map((tile) => (
          <Pressable
            key={tile.key}
            disabled={!tile.onPress}
            onPress={tile.onPress}
            accessibilityRole={tile.onPress ? 'button' : undefined}
            accessibilityLabel={`${tile.label}, ${tile.value}, ${tile.sub}`}
            style={({ pressed }) => ({
              width: '48.6%',
              flexGrow: 1,
              backgroundColor: t.colors.surface,
              borderRadius: t.radius.r3,
              borderWidth: 1,
              borderColor: t.colors.border,
              padding: t.spacing.s3,
              gap: t.spacing.s2,
              opacity: pressed ? 0.75 : 1,
            })}
          >
            <IconTile name={tile.icon} color={tile.color} size={30} />
            <View style={{ gap: 1 }}>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {tile.label}
              </Text>
              <Text
                variant="headline"
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={{ fontWeight: '700', fontVariant: ['tabular-nums'] }}
              >
                {tile.value}
              </Text>
              <Text variant="caption" tone="tertiary" numberOfLines={1}>
                {tile.sub}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

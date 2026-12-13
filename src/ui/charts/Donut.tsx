import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../components/Text';
import { IconTile } from '../icons';
import { useTheme } from '../theme';
import { arcs, ringPath } from './geometry';

export interface DonutSlice {
  key: string;
  label: string;
  value: number; // paise
  color: string;
  icon?: string;
}

/**
 * Where the money went, as a ring with the total in the middle and a legend underneath. Tap a legend row
 * (or its slice) to see that slice's share in the middle. Identity is never colour alone: every slice has a
 * labelled legend row with its icon, amount and share.
 */
export function Donut({
  slices,
  size = 196,
  thickness = 26,
  centerLabel = 'Spent',
  onPressRow,
  legend = true,
}: {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  onPressRow?: (key: string) => void;
  legend?: boolean;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const [focus, setFocus] = useState<string | null>(null);
  const total = slices.reduce((a, s) => a + Math.max(0, s.value), 0);
  const geo = arcs(slices);
  const r = size / 2;
  const focused = focus ? slices.find((s) => s.key === focus) : null;
  const shown = focused ? focused.value : total;
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const pct = (v: number) => (total > 0 ? Math.round((v / total) * 100) : 0);

  return (
    <View style={{ gap: t.spacing.s4 }}>
      <View
        style={{ alignItems: 'center', justifyContent: 'center' }}
        accessible
        accessibilityLabel={`${centerLabel} ${privacy ? 'hidden' : spokenINR(total)}. ${slices
          .map((s) => `${s.label} ${pct(s.value)} percent`)
          .join(', ')}`}
      >
        <Svg width={size} height={size}>
          <G>
            {geo.length === 0 ? (
              <Path d={ringPath(r, r, r - thickness, r, 0, Math.PI * 2)} fill={t.colors.surface3} />
            ) : (
              geo.map((a) => {
                const s = slices.find((x) => x.key === a.key)!;
                const dim = focus && focus !== a.key;
                return (
                  <Path
                    key={a.key}
                    d={ringPath(r, r, r - thickness, r - (focus === a.key ? 0 : 3), a.start, a.end)}
                    fill={s.color}
                    opacity={dim ? 0.3 : 1}
                    stroke={t.colors.surface}
                    strokeWidth={geo.length > 1 ? 2 : 0}
                    onPress={() => setFocus((f) => (f === a.key ? null : a.key))}
                  />
                );
              })
            )}
          </G>
        </Svg>
        <View
          pointerEvents="none"
          style={{ position: 'absolute', alignItems: 'center', maxWidth: size - thickness * 2 - 16 }}
        >
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {focused ? focused.label : centerLabel}
          </Text>
          <Text variant="title2" numberOfLines={1} adjustsFontSizeToFit style={{ fontVariant: ['tabular-nums'] }}>
            {money(shown)}
          </Text>
          {focused ? (
            <Text variant="caption" tone="secondary">
              {pct(focused.value)}% of {centerLabel.toLowerCase()}
            </Text>
          ) : null}
        </View>
      </View>
      {legend ? (
        <View style={{ gap: 2 }}>
          {slices.map((s) => (
            <Pressable
              key={s.key}
              onPress={() => (onPressRow ? onPressRow(s.key) : setFocus((f) => (f === s.key ? null : s.key)))}
              accessibilityRole="button"
              accessibilityLabel={`${s.label}, ${privacy ? 'amount hidden' : spokenINR(s.value)}, ${pct(s.value)} percent`}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: t.spacing.s3,
                minHeight: 48,
                paddingHorizontal: t.spacing.s2,
                borderRadius: t.radius.r2,
                backgroundColor: focus === s.key || pressed ? t.colors.surface2 : 'transparent',
              })}
            >
              {s.icon ? (
                <IconTile name={s.icon} color={s.color} size={32} />
              ) : (
                <View
                  style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: s.color, marginHorizontal: 10 }}
                />
              )}
              <Text variant="subhead" numberOfLines={1} style={{ flex: 1 }}>
                {s.label}
              </Text>
              <Text
                variant="footnote"
                tone="secondary"
                style={{ fontVariant: ['tabular-nums'], minWidth: 36, textAlign: 'right' }}
              >
                {pct(s.value)}%
              </Text>
              <Text variant="subhead" style={{ fontVariant: ['tabular-nums'], minWidth: 84, textAlign: 'right' }}>
                {money(s.value)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

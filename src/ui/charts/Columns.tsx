import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { formatINR, formatINRCompact, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../components/Text';
import { useTheme } from '../theme';
import { niceMax } from './geometry';

export interface ColumnSeries {
  key: string;
  label: string;
  color: string;
}

export interface ColumnItem {
  key: string;
  /** Short axis label; '' leaves the tick blank (for dense charts like days of a month). */
  label: string;
  /** Full name read by VoiceOver and shown when tapped, e.g. "Mon 7 Dec". */
  longLabel?: string;
  /** One value per series, in paise. */
  values: number[];
  /** Draw this column a little stronger (today, the month on screen). */
  highlight?: boolean;
}

/**
 * Vertical bars, one or two series side by side (spent vs earned). Tap a column to read its exact
 * values above the chart. A dashed line marks the average when given. Values sit on a tidy scale.
 */
export function Columns({
  items,
  series,
  height = 160,
  average,
  averageLabel = 'Average',
  onPressItem,
  emptyLabel = 'Nothing yet',
  floatLabels = false,
}: {
  items: ColumnItem[];
  series: ColumnSeries[];
  height?: number;
  average?: number;
  averageLabel?: string;
  onPressItem?: (key: string) => void;
  emptyLabel?: string;
  /** Dense charts (days of a month): let a short axis label overflow its narrow column, centred under it. */
  floatLabels?: boolean;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const [sel, setSel] = useState<string | null>(null);
  const max = niceMax(Math.max(0, average ?? 0, ...items.flatMap((i) => i.values)));
  const money = (p: number) => (privacy ? MASKED_AMOUNT : formatINR(p));
  const selected = sel ? items.find((i) => i.key === sel) : null;
  const all = items.every((i) => i.values.every((v) => v <= 0));
  const barGap = items.length > 20 ? 2 : items.length > 8 ? 4 : 8;

  return (
    <View style={{ gap: t.spacing.s2 }}>
      {/* Readout: tapped column, else the legend. */}
      <View style={{ minHeight: 40, justifyContent: 'center' }} accessibilityLiveRegion="polite">
        {selected ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: t.spacing.s3 }}>
            <Text variant="subhead" tone="secondary">
              {selected.longLabel ?? selected.label}
            </Text>
            {series.map((s, i) => (
              <Text key={s.key} variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
                {series.length > 1 ? `${s.label} ` : ''}
                {money(selected.values[i] ?? 0)}
              </Text>
            ))}
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.s3, alignItems: 'center' }}>
            {series.length > 1
              ? series.map((s) => (
                  <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: s.color }} />
                    <Text variant="footnote" tone="secondary">
                      {s.label}
                    </Text>
                  </View>
                ))
              : null}
            <Text variant="footnote" tone="tertiary">
              {all ? emptyLabel : 'Tap a bar for the amount'}
            </Text>
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: t.spacing.s2 }}>
        <View style={{ flex: 1, height, flexDirection: 'row', alignItems: 'flex-end', gap: barGap }}>
          {/* Recessive guides at the top and middle of the scale. */}
          {[1, 0.5].map((f) => (
            <View
              key={f}
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: height * f,
                height: 1,
                backgroundColor: t.colors.border,
              }}
            />
          ))}
          {average != null && average > 0 ? (
            <View
              pointerEvents="none"
              accessible
              accessibilityLabel={`${averageLabel} ${privacy ? 'hidden' : spokenINR(average)}`}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: (average / max) * height,
                borderTopWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: t.colors.text3,
              }}
            />
          ) : null}
          {items.map((it) => {
            const on = sel === it.key;
            return (
              <Pressable
                key={it.key}
                onPress={() => {
                  setSel((s) => (s === it.key ? null : it.key));
                  onPressItem?.(it.key);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${it.longLabel ?? it.label}: ${series
                  .map(
                    (s, i) =>
                      `${series.length > 1 ? `${s.label} ` : ''}${privacy ? 'hidden' : spokenINR(it.values[i] ?? 0)}`,
                  )
                  .join(', ')}`}
                hitSlop={{ top: 8, bottom: 8 }}
                style={{ flex: 1, height, flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}
              >
                {it.values.map((v, i) => (
                  <View
                    key={i}
                    style={{
                      flex: 1,
                      height: v > 0 ? Math.max(3, (v / max) * height) : 2,
                      borderTopLeftRadius: 4,
                      borderTopRightRadius: 4,
                      backgroundColor: v > 0 ? (series[i]?.color ?? t.colors.primary) : t.colors.surface3,
                      opacity: sel && !on ? 0.35 : it.highlight || on || !items.some((x) => x.highlight) ? 1 : 0.75,
                    }}
                  />
                ))}
              </Pressable>
            );
          })}
        </View>
        <View style={{ height, justifyContent: 'space-between', alignItems: 'flex-end', minWidth: 36 }}>
          <Text variant="caption" tone="tertiary">
            {privacy ? '' : formatINRCompact(max)}
          </Text>
          <Text variant="caption" tone="tertiary">
            {privacy ? '' : formatINRCompact(max / 2)}
          </Text>
          <Text variant="caption" tone="tertiary">
            0
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: barGap, marginRight: 36 + t.spacing.s2 }}>
        {items.map((it) =>
          floatLabels ? (
            <View key={it.key} style={{ flex: 1, alignItems: 'center' }}>
              <Text
                variant="caption"
                tone={it.highlight ? 'primary' : 'tertiary'}
                numberOfLines={1}
                style={{ width: 28, textAlign: 'center', fontWeight: it.highlight ? '600' : '400' }}
              >
                {it.label}
              </Text>
            </View>
          ) : (
            <Text
              key={it.key}
              variant="caption"
              tone={it.highlight ? 'primary' : 'tertiary'}
              numberOfLines={1}
              style={{ flex: 1, textAlign: 'center', fontWeight: it.highlight ? '600' : '400' }}
            >
              {it.label}
            </Text>
          ),
        )}
      </View>
    </View>
  );
}

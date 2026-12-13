/**
 * Plain, accessible charts. One hue (the app's primary) for magnitude: no rainbow of category colours,
 * so identity always comes from the text label next to each bar. Every bar carries its value as text,
 * which doubles as the table view for VoiceOver.
 */
import { View } from 'react-native';

import { formatINR, formatINRCompact, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

export interface BarItem {
  key: string;
  label: string;
  value: number;
  note?: string;
  /** Shown before the label but kept out of VoiceOver (it would read "steaming bowl"). */
  emoji?: string;
}

/** Horizontal bars, longest first. Values are paise. */
export function BarList({ items, max }: { items: BarItem[]; max?: number }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const top = max ?? Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={{ gap: t.spacing.s3 }}>
      {items.map((i) => (
        <View
          key={i.key}
          accessible
          accessibilityLabel={`${i.label}, ${privacy ? 'amount hidden' : spokenINR(i.value)}${i.note ? `, ${i.note}` : ''}`}
          style={{ gap: 4 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: t.spacing.s2 }}>
            <Text variant="subhead" numberOfLines={2} style={{ flex: 1 }}>
              {i.emoji ? `${i.emoji} ` : ''}
              {i.label}
            </Text>
            <Text variant="subhead" style={{ fontVariant: ['tabular-nums'] }}>
              {privacy ? MASKED_AMOUNT : formatINR(i.value)}
            </Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: t.colors.surface2, overflow: 'hidden' }}>
            <View
              style={{
                width: `${Math.max(2, (i.value / top) * 100)}%`,
                height: 8,
                borderRadius: 4,
                backgroundColor: t.colors.primary,
              }}
            />
          </View>
          {i.note ? (
            <Text variant="caption" tone="tertiary">
              {i.note}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Vertical columns with a short label under each and the value above the highlighted one. */
export function Columns({
  items,
  highlight,
  height = 120,
  highlightNote = 'this month',
}: {
  items: BarItem[];
  highlight?: string;
  height?: number;
  highlightNote?: string;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const top = Math.max(1, ...items.map((i) => i.value));
  return (
    <View
      accessible
      accessibilityLabel={items
        .map(
          (i) =>
            `${i.label}${i.key === highlight ? `, ${highlightNote}` : ''}: ${privacy ? 'hidden' : spokenINR(i.value)}`,
        )
        .join('. ')}
      style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2 }}
    >
      {items.map((i) => {
        const on = i.key === highlight;
        return (
          <View key={i.key} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <Text variant="caption" tone={on ? 'primary' : 'tertiary'} numberOfLines={1}>
              {privacy || !i.value ? ' ' : formatINRCompact(i.value)}
            </Text>
            <View
              style={{
                width: '70%',
                height: Math.max(2, (i.value / top) * height),
                borderTopLeftRadius: 4,
                borderTopRightRadius: 4,
                // Inactive bars in text3 (3:1+ against the card); the highlighted one also gets a bold label.
                backgroundColor: on ? t.colors.primary : t.colors.text3,
              }}
            />
            <Text
              variant="caption"
              tone={on ? 'primary' : 'secondary'}
              numberOfLines={1}
              style={on ? { fontWeight: '700' } : undefined}
            >
              {i.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

import { Pressable, View } from 'react-native';

import { formatDateShort } from '../../core/dates';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import type { MoneyPerson } from '../../core/money-overview';
import { Avatar, Card, ProgressBar, Text } from '../../ui/components';
import { StatusPill } from '../../ui/components/StatusPill';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';

/** A steady colour per name, from the chart palette. */
function colorFor(name: string, palette: readonly string[]): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[h % palette.length] ?? palette[0]!;
}

/** One open lend or borrow: who, how much is left, how much came back, and a delete button. */
export function PersonRow({
  p,
  privacy,
  onPress,
  onDelete,
}: {
  p: MoneyPerson;
  privacy: boolean;
  onPress: () => void;
  onDelete: () => void;
}) {
  const t = useTheme();
  const out = p.direction === 'out';
  const money = (v: number) => (privacy ? MASKED_AMOUNT : formatINR(v));
  const line = `${out ? 'Lent' : 'Borrowed'} ${money(p.lent)} · ${out ? 'Returned' : 'Paid'} ${money(p.returned)}`;
  const pct = Math.round(p.progress * 100);
  const spoken = privacy
    ? `${p.person}. Amount hidden. ${pct} percent ${out ? 'returned' : 'paid back'}`
    : `${p.person}. ${spokenINR(p.outstanding)} left. ${out ? 'Lent' : 'Borrowed'} ${spokenINR(p.lent)}, ${
        out ? 'returned' : 'paid back'
      } ${spokenINR(p.returned)}`;
  const due = p.overdue ? '. Overdue' : p.dueDate ? `. Due ${formatDateShort(p.dueDate)}` : '';

  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2, paddingVertical: t.spacing.s3 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${spoken}${due}`}
        accessibilityHint="Record a repayment or mark settled"
        style={({ pressed }) => ({ flex: 1, gap: t.spacing.s2, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s3 }}>
          <Avatar letter={p.person} color={colorFor(p.person, t.colors.series)} size={40} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
              <Text variant="headline" numberOfLines={1} style={{ flexShrink: 1 }}>
                {p.person}
              </Text>
            </View>
            <Text variant="caption" tone="secondary" numberOfLines={1}>
              {line}
            </Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 2 }}>
            <Text
              variant="headline"
              tone={p.overdue ? 'danger' : 'primary'}
              style={{ fontVariant: ['tabular-nums'], fontWeight: '700' }}
              numberOfLines={1}
            >
              {money(p.outstanding)}
            </Text>
            {p.overdue ? <StatusPill label="Overdue" tone="danger" /> : null}
            {p.dueDate && !p.overdue ? (
              <Text variant="caption" tone="tertiary" numberOfLines={1}>
                {`Due ${formatDateShort(p.dueDate)}`}
              </Text>
            ) : null}
          </View>
        </View>
        <ProgressBar
          value={p.progress}
          color={out ? t.colors.success : t.colors.primary}
          label={`${p.person}: ${pct} percent ${out ? 'returned' : 'paid back'}`}
        />
      </Pressable>
      <Pressable
        onPress={onDelete}
        accessibilityRole="button"
        accessibilityLabel={`Delete ${p.person}`}
        hitSlop={8}
        style={({ pressed }) => ({
          width: 44,
          height: 44,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        })}
      >
        <Icon name="trash-outline" size={20} tone="tertiary" />
      </Pressable>
    </Card>
  );
}

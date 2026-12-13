import { memo } from 'react';
import { View } from 'react-native';

import { dayLabel } from '../../core/format';
import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

/** "TUE, 8 DEC ……… ₹1,240": one day's label and what it spent. Sticky in the History list. */
export const DayHeader = memo(function DayHeader({
  date,
  spent,
  received,
}: {
  date: string;
  spent: number;
  received: number;
}) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const label = dayLabel(date);
  // A day with only money in shows that instead, so the right side is never blank.
  const showReceived = spent === 0 && received > 0;
  const total = privacy
    ? MASKED_AMOUNT
    : showReceived
      ? formatINR(received, { signed: true })
      : spent > 0
        ? formatINR(spent)
        : '';
  const spoken = privacy ? 'amount hidden' : spokenINR(showReceived ? received : spent);
  const said = showReceived ? `received ${spoken}` : spent > 0 ? `spent ${spoken}` : null;
  return (
    <View
      testID={`day-header-${date}`}
      accessible
      accessibilityRole="header"
      accessibilityLabel={said ? `${label}, ${said}` : label}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: t.spacing.s5,
        paddingTop: t.spacing.s4,
        paddingBottom: t.spacing.s2,
        backgroundColor: t.colors.bg,
      }}
    >
      <Text
        variant="caption"
        tone="secondary"
        style={{ textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: '600' }}
      >
        {label}
      </Text>
      {total ? (
        <Text
          variant="footnote"
          tone={showReceived && !privacy ? 'success' : 'secondary'}
          style={{ fontWeight: '600', fontVariant: ['tabular-nums'] }}
        >
          {total}
        </Text>
      ) : null}
    </View>
  );
});

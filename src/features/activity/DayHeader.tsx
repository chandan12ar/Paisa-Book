import { memo } from 'react';
import { View } from 'react-native';

import { dayLabel } from '../../core/format';
import { spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Amount, Text } from '../../ui/components';
import { useTheme } from '../../ui/theme';

/** "Today ……… ₹1,240 · +₹500": one day's label with what went out and came in. Sticky in the list. */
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
  const said = [
    spent > 0 ? `spent ${privacy ? 'amount hidden' : spokenINR(spent)}` : null,
    received > 0 ? `received ${privacy ? 'amount hidden' : spokenINR(received)}` : null,
  ].filter(Boolean);
  return (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={said.length ? `${label}, ${said.join(', ')}` : label}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingHorizontal: t.spacing.s4,
        paddingTop: t.spacing.s3,
        paddingBottom: t.spacing.s2,
        backgroundColor: t.colors.bg,
        borderBottomWidth: 1,
        borderBottomColor: t.colors.border,
      }}
    >
      <Text variant="subhead" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <View style={{ flexDirection: 'row', gap: t.spacing.s2, alignItems: 'center' }}>
        {spent > 0 ? <Amount paise={spent} variant="subhead" /> : null}
        {received > 0 ? <Amount paise={received} direction="credit" signed variant="subhead" /> : null}
      </View>
    </View>
  );
});

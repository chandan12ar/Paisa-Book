import type { ReactNode } from 'react';
import { View } from 'react-native';

import { spokenINR } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import { Amount, Card, Text } from '../../ui/components';
import { Icon } from '../../ui/icons';
import { useTheme } from '../../ui/theme';
import type { ActivitySummary } from './buildSections';

function Stat({ icon, label, children }: { icon: string; label: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Icon name={icon} size={13} tone="secondary" />
        <Text variant="caption" tone="secondary">
          {label}
        </Text>
      </View>
      <View style={{ minHeight: t.type.headline.lineHeight }}>{children}</View>
    </View>
  );
}

/** Spent · Received · Entries for what the list shows: one compact card under the month switcher. */
export function MonthSummary({ summary, scopeLabel }: { summary: ActivitySummary; scopeLabel: string }) {
  const t = useTheme();
  const privacy = useUiStore((s) => s.privacyMode);
  const money = (p: number) => (privacy ? 'amount hidden' : spokenINR(p));
  const entries = summary.entries === 1 ? '1 entry' : `${summary.entries} entries`;
  return (
    <View
      testID="month-summary"
      accessible
      accessibilityLabel={`${scopeLabel}: spent ${money(summary.spent)}, received ${money(summary.received)}, ${entries}`}
    >
      <Card style={{ flexDirection: 'row', paddingVertical: t.spacing.s3, gap: t.spacing.s3 }}>
        <Stat icon="trending-down" label="Spent">
          <Amount paise={summary.spent} variant="headline" />
        </Stat>
        <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: t.colors.border }} />
        <Stat icon="trending-up" label="Received">
          <Amount paise={summary.received} direction="credit" variant="headline" />
        </Stat>
        <View style={{ width: 1, alignSelf: 'stretch', backgroundColor: t.colors.border }} />
        <Stat icon="list" label="Entries">
          <Text variant="headline" style={{ fontVariant: ['tabular-nums'] }}>
            {summary.entries}
          </Text>
        </Stat>
      </Card>
    </View>
  );
}

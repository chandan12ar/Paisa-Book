/** Plan: this month's money plan, repayments and advice (the plan is always for the current month). */
import { View } from 'react-native';

import { monthLabel } from '../../../core/dates';
import { currentMonth, useSelectedMonth } from '../../../state/month-store';
import { Card, Text } from '../../../ui/components';
import { Icon } from '../../../ui/icons';
import { useTheme } from '../../../ui/theme';
import { PlanView } from '../../intelligence/PlanView';
import { CardLink, SectionTitle } from '../parts';

export function Plan() {
  const t = useTheme();
  const { isCurrent, reset } = useSelectedMonth();
  const now = currentMonth();
  return (
    <View style={{ gap: t.spacing.s4 }}>
      <SectionTitle
        title={`Plan for ${monthLabel(now)}`}
        line="EMIs, bills, everyday spending and what you can pay back, worked out from your entries."
      />
      {!isCurrent ? (
        <Card style={{ gap: t.spacing.s2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.spacing.s2 }}>
            <Icon name="information-circle" size={18} tone="accent" />
            <Text variant="subhead" style={{ flex: 1 }}>
              The plan is for this month. The other sections show the month you picked.
            </Text>
          </View>
          <CardLink label="Go to this month" onPress={reset} />
        </Card>
      ) : null}
      <PlanView />
    </View>
  );
}

import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { monthLabel } from '../core/dates';
import { SectionTabs } from '../features/insights/SectionTabs';
import { SectionSkeleton } from '../features/insights/SectionSkeleton';
import type { SectionKey } from '../features/insights/icons';
import { Overview } from '../features/insights/sections/Overview';
import { People } from '../features/insights/sections/People';
import { Payees } from '../features/insights/sections/Payees';
import { Plan } from '../features/insights/sections/Plan';
import { Spending } from '../features/insights/sections/Spending';
import { Trends } from '../features/insights/sections/Trends';
import { useIntelligence } from '../features/insights/useIntelligence';
import { useSelectedMonth } from '../state/month-store';
import { Banner, EmptyState, MonthSwitcher, Screen } from '../ui/components';
import { useTheme } from '../ui/theme';

/** The section last opened, kept while the app runs so coming back to the tab lands where you were. */
let lastSection: SectionKey = 'overview';

/** Intelligence: the month at a glance, where money went, people, trends, payees and the plan, each in its own section. */
export default function Intelligence() {
  const t = useTheme();
  const [section, setSectionState] = useState<SectionKey>(lastSection);
  const setSection = (k: SectionKey) => {
    lastSection = k;
    setSectionState(k);
  };
  const { month } = useSelectedMonth();
  return (
    <Screen>
      <MonthSwitcher />
      <SectionTabs value={section} onChange={setSection} />
      <View style={{ gap: t.spacing.s4 }}>
        {section === 'plan' ? (
          <Plan />
        ) : (
          <MonthSection section={section} month={month} onOpenPlan={() => setSection('plan')} />
        )}
      </View>
    </Screen>
  );
}

function MonthSection({
  section,
  month,
  onOpenPlan,
}: {
  section: Exclude<SectionKey, 'plan'>;
  month: string;
  onOpenPlan: () => void;
}) {
  const { data, error, reload } = useIntelligence(month);
  if (error && !data)
    return (
      <EmptyState
        icon="alert-circle"
        title="Could not load this month"
        line="Something went wrong reading your entries on this phone."
        primary={{ label: 'Try again', onPress: reload }}
      />
    );
  // Skeleton until the picked month's figures arrive, so another month's numbers never sit under its name.
  if (!data || data.month !== month) return <SectionSkeleton section={section} />;
  if (!data.anyEver)
    return (
      <EmptyState
        icon="sparkles"
        title="Nothing to show yet"
        line="This fills in as entries arrive. Paste a few bank messages to start."
        primary={{ label: 'Paste messages', onPress: () => router.push('/inbox') }}
      />
    );
  return (
    <>
      {error ? (
        <Banner
          tone="warn"
          title={`Could not refresh ${monthLabel(month)}`}
          line="These figures may be out of date. Tap to try again."
          onPress={reload}
        />
      ) : null}
      {section === 'overview' ? <Overview data={data} onOpenPlan={onOpenPlan} /> : null}
      {section === 'spending' ? <Spending data={data} /> : null}
      {section === 'people' ? <People data={data} /> : null}
      {section === 'trends' ? <Trends data={data} /> : null}
      {section === 'payees' ? <Payees data={data} /> : null}
    </>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '../ui/ScreenError';

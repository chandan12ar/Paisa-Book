import { useState } from 'react';

import { Breakdown } from '../../features/insights/Breakdown';
import { PlanView } from '../../features/intelligence/PlanView';
import { Screen, Segmented } from '../../ui/components';

type View = 'plan' | 'breakdown';

/** Intelligence: this month's plan and advice, and the breakdown of where money went. */
export default function Intelligence() {
  const [view, setView] = useState<View>('plan');
  return (
    <Screen title="Intelligence">
      <Segmented<View>
        value={view}
        onChange={setView}
        accessibilityLabel="Intelligence view"
        options={[
          { value: 'plan', label: 'Plan & advice' },
          { value: 'breakdown', label: 'Breakdown' },
        ]}
      />
      {view === 'plan' ? <PlanView /> : <Breakdown />}
    </Screen>
  );
}

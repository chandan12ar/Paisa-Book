import { EmptyState, Screen } from '../../ui/components';

export default function Insights() {
  return (
    <Screen title="Insights">
      <EmptyState emoji="📊" title="Nothing to show yet" line="Insights appear after your first week of spending." />
    </Screen>
  );
}

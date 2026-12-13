import { EmptyState, Screen } from '../../ui/components';

export default function Placeholder() {
  return (
    <Screen title="Add expense">
      <EmptyState emoji="➕" title="Coming in Phase 1" line="" />
    </Screen>
  );
}

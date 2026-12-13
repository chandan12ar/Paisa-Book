import { EmptyState, Screen } from '../../ui/components';

export default function Placeholder() {
  return (
    <Screen title="Activity">
      <EmptyState emoji="🧾" title="No spending yet" line="Paste a bank SMS or add one by hand." />
    </Screen>
  );
}

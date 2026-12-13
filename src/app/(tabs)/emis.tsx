import { EmptyState, Screen } from '../../ui/components';

export default function Emis() {
  return (
    <Screen title="EMIs">
      <EmptyState emoji="🧾" title="No EMIs yet" line="Add your EMIs and Kharcha will remind you before every due date and catch double debits." />
    </Screen>
  );
}

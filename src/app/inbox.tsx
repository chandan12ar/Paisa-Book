import { EmptyState, Screen } from '../ui/components';

export default function Placeholder() {
  return (
    <Screen title="Inbox">
      <EmptyState emoji="📥" title="Inbox is empty" line="Paste bank messages to log them." />
    </Screen>
  );
}

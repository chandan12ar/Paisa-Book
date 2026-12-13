import { router } from 'expo-router';

import { APP_TAGLINE } from '../../config/app';
import { Button, Card, Screen, Text } from '../../ui/components';

export default function Home() {
  return (
    <Screen title="Home">
      <Card>
        <Text variant="headline">{APP_TAGLINE}</Text>
        <Text tone="secondary">Your data stays on this phone. Bank messages reach it encrypted through your own relay.</Text>
      </Card>
      <Button label="Add expense" onPress={() => router.push('/txn/new')} />
      <Button label="Paste bank messages" kind="secondary" onPress={() => router.push('/inbox')} />
    </Screen>
  );
}

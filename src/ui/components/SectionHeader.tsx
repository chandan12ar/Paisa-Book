import { Pressable, View } from 'react-native';

import { Text } from './Text';

export function SectionHeader({ title, action }: { title: string; action?: { label: string; onPress: () => void } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 8 }}>
      <Text
        variant="footnote"
        tone="secondary"
        accessibilityRole="header"
        style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}
      >
        {title}
      </Text>
      {action ? (
        <Pressable
          onPress={action.onPress}
          accessibilityRole="button"
          hitSlop={12}
          style={{ minHeight: 44, justifyContent: 'flex-end' }}
        >
          <Text variant="footnote" tone="accent">
            {action.label}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

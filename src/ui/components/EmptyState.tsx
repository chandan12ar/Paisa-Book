import { View } from 'react-native';

import { useTheme } from '../theme';
import { Button } from './Button';
import { Text } from './Text';

interface Action {
  label: string;
  onPress: () => void;
}

export function EmptyState({ emoji, title, line, primary, secondary }: { emoji: string; title: string; line?: string; primary?: Action; secondary?: Action }) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: t.spacing.s10, gap: t.spacing.s3 }} accessible accessibilityLabel={`${title}. ${line ?? ''}`}>
      <Text style={{ fontSize: 44, lineHeight: 52 }} importantForAccessibility="no">
        {emoji}
      </Text>
      <Text variant="title2" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {line ? (
        <Text tone="secondary" style={{ textAlign: 'center' }}>
          {line}
        </Text>
      ) : null}
      <View style={{ alignSelf: 'stretch', gap: t.spacing.s2, marginTop: t.spacing.s2 }}>
        {primary ? <Button label={primary.label} onPress={primary.onPress} /> : null}
        {secondary ? <Button label={secondary.label} onPress={secondary.onPress} kind="secondary" /> : null}
      </View>
    </View>
  );
}

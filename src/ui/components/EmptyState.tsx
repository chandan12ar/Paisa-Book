import { View } from 'react-native';

import { IconTile } from '../icons';
import { useTheme } from '../theme';
import { Button } from './Button';
import { Text } from './Text';

interface Action {
  label: string;
  onPress: () => void;
}

export function EmptyState({
  emoji,
  icon,
  title,
  line,
  primary,
  secondary,
}: {
  /** Prefer icon: an icon name from the app's set, drawn large on a tinted tile. */
  emoji?: string;
  icon?: string;
  title: string;
  line?: string;
  primary?: Action;
  secondary?: Action;
}) {
  const t = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: t.spacing.s10, gap: t.spacing.s3 }}>
      {/* Only the words are one VoiceOver stop; the buttons stay separate so they can be reached. */}
      <View
        style={{ alignItems: 'center', gap: t.spacing.s3 }}
        accessible
        accessibilityLabel={line ? `${title}. ${line}` : title}
      >
        {icon ? (
          <IconTile name={icon} size={72} iconSize={36} />
        ) : emoji ? (
          <Text style={{ fontSize: 44, lineHeight: 52 }} importantForAccessibility="no" accessibilityElementsHidden>
            {emoji}
          </Text>
        ) : null}
        <Text variant="title2" style={{ textAlign: 'center' }}>
          {title}
        </Text>
        {line ? (
          <Text tone="secondary" style={{ textAlign: 'center' }}>
            {line}
          </Text>
        ) : null}
      </View>
      <View style={{ alignSelf: 'stretch', gap: t.spacing.s2, marginTop: t.spacing.s2 }}>
        {primary ? <Button label={primary.label} onPress={primary.onPress} /> : null}
        {secondary ? <Button label={secondary.label} onPress={secondary.onPress} kind="secondary" /> : null}
      </View>
    </View>
  );
}

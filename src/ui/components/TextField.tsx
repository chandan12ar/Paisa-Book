import { TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '../theme';
import { Text } from './Text';

interface Props extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
}

export function TextField({ label, error, hint, style, ...rest }: Props) {
  const t = useTheme();
  return (
    <View style={{ gap: t.spacing.s1 }}>
      <Text variant="footnote" tone="secondary">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={error ? `${label}. Error: ${error}` : label}
        accessibilityHint={error ? undefined : hint}
        placeholderTextColor={t.colors.text3}
        style={[
          t.type.body,
          {
            color: t.colors.text,
            backgroundColor: t.colors.surface2,
            borderRadius: t.radius.r2,
            borderWidth: 1,
            borderColor: error ? t.colors.danger : t.colors.fieldBorder,
            paddingHorizontal: t.spacing.s3,
            paddingVertical: t.spacing.s3,
            minHeight: 48,
          },
          style,
        ]}
        {...rest}
      />
      {error ? (
        <Text variant="footnote" tone="danger" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="footnote" tone="tertiary">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

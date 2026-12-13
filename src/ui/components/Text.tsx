import { Text as RNText, type TextProps } from 'react-native';

import { useTheme } from '../theme';
import type { TypeVariant } from '../theme/type';

type Tone = 'primary' | 'secondary' | 'tertiary' | 'accent' | 'success' | 'warning' | 'danger';

export interface AppTextProps extends TextProps {
  variant?: TypeVariant;
  tone?: Tone;
}

export function Text({ variant = 'body', tone = 'primary', style, ...rest }: AppTextProps) {
  const t = useTheme();
  const color = {
    primary: t.colors.text,
    secondary: t.colors.text2,
    tertiary: t.colors.text3,
    accent: t.colors.primary,
    success: t.colors.success,
    warning: t.colors.warning,
    danger: t.colors.danger,
  }[tone];
  return <RNText {...rest} style={[t.type[variant], { color }, style]} />;
}

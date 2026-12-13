import { Text as RNText, StyleSheet, type TextProps, type TextStyle } from 'react-native';

import { useFontsReady } from '../../state/fonts-ready';
import { fontFor } from '../theme/fonts';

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
  const ready = useFontsReady();
  if (!ready) return <RNText {...rest} style={[t.type[variant], { color }, style]} />;
  const flat: TextStyle = StyleSheet.flatten([t.type[variant], style]) ?? {};
  const heading = variant === 'largeTitle' || variant === 'title1' || variant === 'title2';
  const fontFamily = flat.fontFamily ?? fontFor(heading, flat.fontWeight);
  return <RNText {...rest} style={[t.type[variant], { color }, style, { fontFamily, fontWeight: 'normal' }]} />;
}

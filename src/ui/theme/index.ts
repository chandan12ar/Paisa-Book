import { useColorScheme } from 'react-native';

import { useUiStore } from '../../state/ui-store';
import { dark, light, type ColorTokens } from './colors';
import { motion } from './motion';
import { radius } from './radius';
import { spacing } from './spacing';
import { type } from './type';

export interface Theme {
  scheme: 'light' | 'dark';
  colors: ColorTokens;
  spacing: typeof spacing;
  radius: typeof radius;
  type: typeof type;
  motion: typeof motion;
}

export function makeTheme(scheme: 'light' | 'dark'): Theme {
  return { scheme, colors: scheme === 'dark' ? dark : light, spacing, radius, type, motion };
}

/** Current theme: user override (Settings) or the system scheme. */
export function useTheme(): Theme {
  const system = useColorScheme();
  const pref = useUiStore((s) => s.themePref);
  const scheme = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;
  return makeTheme(scheme);
}

export { dark, light, spacing, radius, type, motion };
export type { ColorTokens };

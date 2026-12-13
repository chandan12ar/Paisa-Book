import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Sora_600SemiBold } from '@expo-google-fonts/sora/600SemiBold';
import { Sora_700Bold } from '@expo-google-fonts/sora/700Bold';
import type { TextStyle } from 'react-native';

/** Bundled with the app (no font server is contacted): Sora for headings, Inter for everything else. */
export const FONT_FILES = {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Sora_600SemiBold,
  Sora_700Bold,
};

type Weight = NonNullable<TextStyle['fontWeight']>;

function weightNumber(w: Weight | undefined): number {
  if (w == null || w === 'normal') return 400;
  if (w === 'bold') return 700;
  const n = typeof w === 'number' ? w : parseInt(w, 10);
  return Number.isFinite(n) ? n : 400;
}

/**
 * The font family for a weight. Each family file is one weight, so the caller also sets
 * fontWeight to 'normal' (otherwise browsers fake-bold an already bold face).
 */
export function fontFor(heading: boolean, weight: Weight | undefined): string {
  const n = weightNumber(weight);
  if (heading) return n >= 700 ? 'Sora_700Bold' : 'Sora_600SemiBold';
  if (n >= 700) return 'Inter_700Bold';
  if (n >= 600) return 'Inter_600SemiBold';
  if (n >= 500) return 'Inter_500Medium';
  return 'Inter_400Regular';
}

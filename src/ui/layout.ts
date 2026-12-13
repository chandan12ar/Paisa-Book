import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Height the bottom tab bar takes above the home-indicator inset. The iOS 26 tab bar floats and is about
 * 48 pt tall plus its margin; older iPhones use the classic 49 pt bar. 56 clears both.
 */
export const TAB_BAR_HEIGHT = 56;

/** Distance from the screen's bottom edge that a floating control on a tab screen must stay above. */
export function tabBarClearance(bottomInset: number): number {
  return bottomInset + TAB_BAR_HEIGHT;
}

export function useTabBarClearance(): number {
  return tabBarClearance(useSafeAreaInsets().bottom);
}

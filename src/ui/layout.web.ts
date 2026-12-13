/**
 * Web app: the bottom tab bar is a classic bar that sits below the screen's content (not floating over it),
 * so floating controls only need a small gap. Same exports as layout.ts.
 */
export const TAB_BAR_HEIGHT = 0;

export function tabBarClearance(_bottomInset: number): number {
  return 0;
}

export function useTabBarClearance(): number {
  return 0;
}

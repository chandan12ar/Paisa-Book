/**
 * Extra space a full-screen sheet (a react-native Modal) needs at its top to clear the status bar. On the
 * phone app the page sheet already sits below it, so 0. (Web: see sheet-insets.web.ts.)
 */
export function useSheetTopInset(): number {
  return 0;
}

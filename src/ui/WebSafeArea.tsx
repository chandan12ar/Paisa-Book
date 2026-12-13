import type { ReactNode } from 'react';

/** Phone app: the native safe-area insets are right as they are. (Web: see WebSafeArea.web.tsx.) */
export function WebSafeArea({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

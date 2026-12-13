/**
 * App lock. In Expo Go on iOS, expo-local-authentication uses the device passcode (Face ID needs the
 * native build). Locks on launch and after DEFAULTS.lockTimeoutSeconds in the background.
 */
import * as LocalAuthentication from 'expo-local-authentication';

import { APP_NAME, DEFAULTS } from '../config/app';

export async function canAuthenticate(): Promise<boolean> {
  const enrolled = await LocalAuthentication.getEnrolledLevelAsync();
  return enrolled !== LocalAuthentication.SecurityLevel.NONE;
}

export async function authenticate(): Promise<boolean> {
  if (!(await canAuthenticate())) return true; // no passcode set on the phone: nothing to check against
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage: `Unlock ${APP_NAME}`,
    disableDeviceFallback: false,
    cancelLabel: 'Cancel',
  });
  return res.success;
}

/** Pure helper: should we lock again after coming back from the background? */
export function shouldRelock(
  backgroundedAt: number | null,
  now: number,
  timeoutSeconds: number = DEFAULTS.lockTimeoutSeconds,
): boolean {
  if (backgroundedAt == null) return false;
  return now - backgroundedAt >= timeoutSeconds * 1000;
}

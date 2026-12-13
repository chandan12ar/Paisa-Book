/** Single place for the product name, so a rename is one edit (also app.config.ts). */
export const APP_NAME = 'Paisa Book';
export const APP_TAGLINE = 'Every rupee, automatically.';

/** Time zone used for all business dates and schedules. */
export const APP_TIME_ZONE = 'Asia/Kolkata';

export const DEFAULTS = {
  lockTimeoutSeconds: 60,
  quietHours: { start: '22:00', end: '07:00' },
  relaySyncIntervalMs: 60_000,
  relayTtlDays: 7,
  undoToastMs: 5_000,
  reviewConfidenceThreshold: 80,
} as const;

export const FEATURES = {
  /** Native capture (App Intent) and SQLCipher need a paid Apple build; off in Expo Go. */
  nativeCapture: false,
  cloudAi: false,
} as const;

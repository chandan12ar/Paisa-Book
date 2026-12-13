/** Wording that depends on where the app runs. Phone app (Expo Go) here; the web app uses host.web.ts. */
export const IS_WEB_APP = false;

export const HOST_COPY = {
  whereDataLives: 'Your data lives only on this phone, inside Expo Go. If Expo Go is deleted, so is your data.',
  notificationsOff: 'Nothing scheduled. If you expected reminders, allow notifications for Expo Go in iPhone Settings.',
} as const;

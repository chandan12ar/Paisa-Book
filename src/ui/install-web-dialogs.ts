/**
 * Web app only (see index.web.js): Alert.alert and Alert.prompt open in-app dialogs (DialogHost) instead of
 * the browser's blocking pop-ups, which can freeze the iPhone home-screen app.
 */
import { Alert } from 'react-native';

import { alertRequest, promptRequest, useDialogStore, type DialogButton } from '../state/dialog-store';

export function installWebDialogs(): void {
  if (typeof window === 'undefined') return;
  const A = Alert as unknown as {
    alert: (title: string, message?: string, buttons?: DialogButton[]) => void;
    prompt: (...args: Parameters<typeof promptRequest>) => void;
  };
  A.alert = (title, message, buttons) => useDialogStore.getState().push(alertRequest(title, message, buttons));
  A.prompt = (...args) => useDialogStore.getState().push(promptRequest(...args));
}

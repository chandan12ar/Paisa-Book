/** Puts the browser-dialog stand-ins in place of Alert.alert and Alert.prompt (web app only; see index.web.js). */
import { Alert } from 'react-native';

import { webAlert, webPrompt, type BrowserDialogs, type DialogButton } from './web-dialogs';

export function installWebDialogs(): void {
  if (typeof window === 'undefined') return;
  const d: BrowserDialogs = {
    alert: (t) => window.alert(t),
    confirm: (t) => window.confirm(t),
    prompt: (t, v) => window.prompt(t, v),
  };
  const A = Alert as unknown as {
    alert: (title: string, message?: string, buttons?: DialogButton[]) => void;
    prompt: (...args: Parameters<typeof webPrompt> extends [unknown, ...infer R] ? R : never) => void;
  };
  A.alert = (title, message, buttons) => webAlert(d, title, message, buttons);
  A.prompt = (...args) => webPrompt(d, ...args);
}

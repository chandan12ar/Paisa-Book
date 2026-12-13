/**
 * Web app: React Native Web's Alert does nothing, but the app asks before every delete, export or reset.
 * These stand-ins use the browser's own dialogs (which iPhone Safari shows as native sheets), so every
 * confirmation still appears. Pure functions over the three browser calls, so they can be tested.
 */
export interface DialogButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: (value?: string) => void;
}

export interface BrowserDialogs {
  alert: (text: string) => void;
  confirm: (text: string) => boolean;
  prompt: (text: string, initial?: string) => string | null;
}

function heading(title: string, message?: string): string {
  return message ? `${title}\n\n${message}` : title;
}

function okLine(text?: string): string {
  return `Press OK to ${(text ?? 'continue').toLowerCase()}.`;
}

/** Alert.alert: one button is a notice; otherwise each action is offered in turn, Cancel ends it. */
export function webAlert(d: BrowserDialogs, title: string, message?: string, buttons?: DialogButton[]): void {
  const list = buttons && buttons.length ? buttons : [{ text: 'OK' }];
  const cancel = list.find((b) => b.style === 'cancel');
  const actions = list.filter((b) => b !== cancel);
  if (actions.length === 0) {
    d.alert(heading(title, message));
    cancel?.onPress?.();
    return;
  }
  if (actions.length === 1 && !cancel) {
    d.alert(heading(title, message));
    actions[0]!.onPress?.();
    return;
  }
  for (const a of actions) {
    if (d.confirm(`${heading(title, message)}\n\n${okLine(a.text)}`)) {
      a.onPress?.();
      return;
    }
  }
  cancel?.onPress?.();
}

/**
 * Alert.prompt: asks for the text; a filled answer goes to the main button (the last one that isn't Cancel).
 * Left empty, any other buttons (like "Use my income") are offered in turn.
 */
export function webPrompt(
  d: BrowserDialogs,
  title: string,
  message?: string,
  buttons?: DialogButton[] | ((value?: string) => void),
  _type?: string,
  defaultValue?: string,
): void {
  const list: DialogButton[] = typeof buttons === 'function' ? [{ text: 'OK', onPress: buttons }] : (buttons ?? []);
  const cancel = list.find((b) => b.style === 'cancel');
  const actions = list.filter((b) => b !== cancel);
  const main = actions[actions.length - 1];
  const extras = actions.slice(0, -1);
  const value = d.prompt(heading(title, message), defaultValue ?? '');
  if (value == null) {
    cancel?.onPress?.();
    return;
  }
  if (value.trim() === '' && extras.length) {
    for (const x of extras) {
      if (d.confirm(`${title}\n\n${okLine(x.text)}`)) {
        x.onPress?.();
        return;
      }
    }
    cancel?.onPress?.();
    return;
  }
  main?.onPress?.(value);
}

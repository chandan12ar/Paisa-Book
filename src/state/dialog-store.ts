/**
 * In-app dialogs for the web app. The browser's own alert/confirm/prompt block the page, and in the iPhone
 * home-screen app they can leave it frozen (taps and scrolling stop). So Alert.alert and Alert.prompt on the
 * web queue a dialog here instead, and DialogHost draws it inside the app.
 */
import { create } from 'zustand';

export interface DialogButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: (value?: string) => void;
}

export interface DialogRequest {
  id: number;
  title: string;
  message?: string;
  /** Present for a prompt: the field starts with this text. */
  input?: { initial: string; keyboard: 'text' | 'decimal' | 'numeric' | 'email' | 'secure' };
  buttons: DialogButton[];
}

interface DialogState {
  queue: DialogRequest[];
  push: (d: Omit<DialogRequest, 'id'>) => void;
  /** Closes the dialog on top and runs the chosen button (with the typed text for a prompt). */
  answer: (id: number, button: DialogButton | null, value?: string) => void;
}

let n = 0;
export const useDialogStore = create<DialogState>((set, get) => ({
  queue: [],
  push: (d) => set((s) => ({ queue: [...s.queue, { ...d, id: ++n }] })),
  answer: (id, button, value) => {
    const d = get().queue.find((q) => q.id === id);
    if (!d) return;
    set((s) => ({ queue: s.queue.filter((q) => q.id !== id) }));
    const chosen = button ?? d.buttons.find((b) => b.style === 'cancel') ?? null;
    chosen?.onPress?.(d.input ? value : undefined);
  },
}));

function keyboardOf(type?: string, keyboardType?: string): NonNullable<DialogRequest['input']>['keyboard'] {
  if (type === 'secure-text') return 'secure';
  if (keyboardType === 'decimal-pad') return 'decimal';
  if (keyboardType === 'number-pad' || keyboardType === 'numeric') return 'numeric';
  if (keyboardType === 'email-address') return 'email';
  return 'text';
}

/** Alert.alert → a dialog. With no buttons it is a notice with OK. */
export function alertRequest(title: string, message?: string, buttons?: DialogButton[]): Omit<DialogRequest, 'id'> {
  return { title, message, buttons: buttons && buttons.length ? buttons : [{ text: 'OK' }] };
}

/** Alert.prompt → a dialog with a field. A bare callback becomes Cancel + OK. */
export function promptRequest(
  title: string,
  message?: string,
  buttons?: DialogButton[] | ((value?: string) => void),
  type?: string,
  defaultValue?: string,
  keyboardType?: string,
): Omit<DialogRequest, 'id'> {
  const list: DialogButton[] =
    typeof buttons === 'function'
      ? [
          { text: 'Cancel', style: 'cancel' },
          { text: 'OK', onPress: buttons },
        ]
      : buttons && buttons.length
        ? buttons
        : [{ text: 'Cancel', style: 'cancel' }, { text: 'OK' }];
  return {
    title,
    message,
    buttons: list,
    input: { initial: defaultValue ?? '', keyboard: keyboardOf(type, keyboardType) },
  };
}

/** The button Enter presses: the last one that isn't Cancel. */
export function mainButton(d: Pick<DialogRequest, 'buttons'>): DialogButton | null {
  const actions = d.buttons.filter((b) => b.style !== 'cancel');
  return actions[actions.length - 1] ?? null;
}

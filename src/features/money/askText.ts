import { Alert, type KeyboardTypeOptions } from 'react-native';

/** Asks for one line of text with the iOS prompt (the web app uses the browser's prompt). Empty answers are ignored. */
export function askText(
  title: string,
  message: string,
  onText: (text: string) => void,
  opts: { keyboardType?: KeyboardTypeOptions; initial?: string; saveLabel?: string } = {},
) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: opts.saveLabel ?? 'Next',
        onPress: (v?: string) => {
          const s = (v ?? '').trim();
          if (s) onText(s);
        },
      },
    ],
    'plain-text',
    opts.initial ?? '',
    opts.keyboardType ?? 'default',
  );
}

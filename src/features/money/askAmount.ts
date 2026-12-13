import { Alert } from 'react-native';

import { parseAmountToPaise } from '../../core/money';

/** Asks for a rupee amount with the iOS prompt; extra buttons go between Cancel and Save. `initial` prefills it. */
export function askAmount(
  title: string,
  message: string,
  onAmount: (paise: number) => void,
  extra: { text: string; onPress: () => void }[] = [],
  initial = '',
) {
  Alert.prompt(
    title,
    message,
    [
      { text: 'Cancel', style: 'cancel' },
      ...extra,
      {
        text: 'Save',
        onPress: (v?: string) => {
          const p = parseAmountToPaise(v ?? '');
          if (p == null || p <= 0) {
            Alert.alert('Enter an amount', 'For example 500 or 1,250.50');
            return;
          }
          onAmount(p);
        },
      },
    ],
    'plain-text',
    initial,
    'decimal-pad',
  );
}

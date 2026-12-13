import { formatINR, MASKED_AMOUNT, spokenINR, type Paise } from '../../core/money';
import { useUiStore } from '../../state/ui-store';
import type { TypeVariant } from '../theme/type';
import { AMOUNT_MAX_SCALE } from '../theme/type';
import { Text } from './Text';

interface Props {
  paise: Paise;
  direction?: 'debit' | 'credit' | 'neutral';
  variant?: TypeVariant;
  signed?: boolean;
}

/** Every amount in the app goes through this: Indian format, colour by direction, privacy mask. */
export function Amount({ paise, direction = 'neutral', variant = 'body', signed = false }: Props) {
  const privacy = useUiStore((s) => s.privacyMode);
  const text = privacy
    ? MASKED_AMOUNT
    : formatINR(direction === 'credit' && signed ? Math.abs(paise) : paise, {
        signed: signed && direction === 'credit',
      });
  return (
    <Text
      variant={variant}
      tone={direction === 'credit' ? 'success' : 'primary'}
      maxFontSizeMultiplier={AMOUNT_MAX_SCALE}
      style={{ fontVariant: ['tabular-nums'] }}
      accessibilityLabel={privacy ? 'Amount hidden' : spokenINR(paise)}
    >
      {text}
    </Text>
  );
}

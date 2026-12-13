import { formatINR, MASKED_AMOUNT, spokenINR } from '../../core/money';

/** Amount formatters for one privacy setting: `fmt` for the screen, `spoken` for VoiceOver labels. */
export interface Fmt {
  fmt: (p: number) => string;
  spoken: (p: number) => string;
  /** Like `spoken`, but says "amount hidden" when it stands alone after a label. */
  spokenAmount: (p: number) => string;
}

export function makeFmt(privacy: boolean): Fmt {
  return {
    fmt: (p) => (privacy ? MASKED_AMOUNT : formatINR(p)),
    spoken: (p) => (privacy ? 'hidden' : spokenINR(p)),
    spokenAmount: (p) => (privacy ? 'amount hidden' : spokenINR(p)),
  };
}

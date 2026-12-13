import { parseAmountToPaise } from '../../money';
import type { Channel, ProfileFields } from '../types';

export function amt(s: string | undefined): number | undefined {
  if (!s) return undefined;
  const p = parseAmountToPaise(s.replace(/\s/g, ''));
  return p != null && p > 0 ? p : undefined;
}

export function l4(s: string | undefined): string | null | undefined {
  if (s === undefined) return undefined;
  return s.length > 4 ? s.slice(-4) : s.padStart(4, '0');
}

export function clean(s: string | undefined): string | undefined {
  if (!s) return undefined;
  const t = s
    .replace(/\s+/g, ' ')
    .replace(/[\s.:;,*-]+$/, '')
    .trim();
  return t.length >= 2 ? t : undefined;
}

/** UPI narration "UPI/P2M/TEST123/SWIGGY/..." → merchant + reference. */
export function upiNarration(text: string): ProfileFields | null {
  const m = /\bUPI\/(?:P2[AM]|DR|CR)\/([A-Z0-9]{6,22})\/([^/\n]+)/i.exec(text);
  if (!m) return null;
  const autopay = /auto\s?pay|mandate/i.test(text);
  return {
    reference: m[1]!.toUpperCase(),
    merchantRaw: clean(m[2]),
    channel: (autopay ? 'upi_autopay' : 'upi') as Channel,
  };
}

export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

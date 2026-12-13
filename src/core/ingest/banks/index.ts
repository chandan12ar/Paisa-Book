import type { BankId, BankProfile } from '../types';
import { ACCOUNT_RE } from '../patterns';
import { axis } from './axis';
import { hdfc } from './hdfc';
import { icici } from './icici';
import { kotak } from './kotak';
import { phonepe } from './phonepe';
import { sbi } from './sbi';
import { unionbank } from './unionbank';

export const PROFILES: BankProfile[] = [unionbank, icici, hdfc, sbi, axis, kotak, phonepe];

/** Sender id first (e.g. "VM-UNIONB-S"), then the bank's name in the text. */
export function detectBank(text: string, sender: string | null): BankId | null {
  if (sender) {
    const s = sender.toUpperCase();
    for (const p of PROFILES) if (p.senderHints.some((h) => s.includes(h))) return p.id;
  }
  for (const p of PROFILES) if (p.nameHints.test(text)) return p.id;
  return ACCOUNT_RE.test(text) ? 'generic' : null;
}

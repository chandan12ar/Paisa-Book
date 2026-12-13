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

/** Where a narration's free-text name stops inside a one-line SMS ("SWIGGY LIMITED AVL BAL RS:1,884"). */
const NAME_STOP =
  /\s+(?:avl|avail(?:able)?|bal(?:ance)?|on|ref|refno|not\s+you|if\s+not|call|via|clr|closing)\b.*$|\s-.*$|[.,;(].*$/i;

function cutName(s: string | undefined): string | undefined {
  if (!s) return undefined;
  return clean(s.replace(NAME_STOP, ''));
}

/** A reference token: 6–22 letters/digits with at least one digit. */
function isRef(s: string): boolean {
  return /^[A-Z0-9]{6,22}$/i.test(s) && /\d/.test(s);
}

const CHANNEL_OF: Record<string, Channel> = {
  upi: 'upi',
  imps: 'imps',
  neft: 'neft',
  rtgs: 'rtgs',
  ach: 'nach',
  nach: 'nach',
  ecs: 'nach',
};

/**
 * Slash/dash/star narrations banks put in alerts, in either order of name and reference:
 * "UPI/P2M/TEST123/SWIGGY/..." · "UPI/DR/TEST123/SWIGGY LIMITED" · "IMPS/TEST123/MEENA S" ·
 * "NEFT/ACME TECH/TEST123" · "Info:NEFT-TEST123-ACME TECH PVT LTD" · "Info: ACH*BAJAJ FINANCE LTD*TEST123".
 */
export function upiNarration(text: string): ProfileFields | null {
  const slash = /\b(UPI|IMPS|NEFT|RTGS|NACH|ACH|ECS)\s*([/*])([^\n]+)/i.exec(text);
  const dash = slash ? null : /\binfo\s*:?\s*(UPI|IMPS|NEFT|RTGS|NACH|ACH|ECS)\s*(-)([^\n]+)/i.exec(text);
  const m = slash ?? dash;
  if (!m) return null;
  const parts = m[3]!
    .split(m[2]!)
    .map((p) => p.trim())
    .filter((p) => p && !/^(?:P2[AM]|DR|CR|D|C)$/i.test(p));
  if (parts.some((p) => /\b(?:pin|otp|cvv|password)\b/i.test(p))) return null; // "never share UPI/PIN"
  let reference: string | undefined;
  let name: string | undefined;
  for (const p of parts.slice(0, 4)) {
    const head = /^[A-Z0-9]+/i.exec(p)?.[0] ?? '';
    const tail = p.slice(head.length);
    const refLike = isRef(head) && (tail === '' || /^[.,;)]|^\s+(?:avl|avail|bal|on|not|if|call|ref)\b/i.test(tail));
    if (!reference && refLike) reference = head.toUpperCase();
    else if (!name && /[a-z]{2,}/i.test(p)) name = cutName(p);
    if (reference && name) break;
  }
  if (!reference && !name) return null;
  let channel = CHANNEL_OF[m[1]!.toLowerCase()]!;
  if (channel === 'upi' && /auto\s?pay|mandate/i.test(text)) channel = 'upi_autopay';
  const out: ProfileFields = { channel };
  if (reference) out.reference = reference;
  if (name) out.merchantRaw = name;
  return out;
}

export function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

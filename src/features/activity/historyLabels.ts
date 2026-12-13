import { KIND_LABELS, PAY_METHOD_LABELS } from '../../core/format';
import type { TxnView } from '../../data/repos/transactions';

/** Where an entry came from, in one or two words for the History row. */
export const SOURCE_SHORT: Record<string, string> = {
  sms: 'SMS',
  notification: 'Notification',
  paste: 'Pasted',
  file: 'File',
  csv: 'Statement',
  manual: 'Manual',
  legacy: 'Imported',
  recurring: 'Recurring',
};

type Cat = { name: string } | null | undefined;
type Row = Pick<TxnView, 'kind' | 'merchantName' | 'note' | 'payMethod' | 'source'>;

function specialKind(t: Pick<TxnView, 'kind'>): string | null {
  return t.kind !== 'expense' && t.kind !== 'income' ? (KIND_LABELS[t.kind] ?? null) : null;
}

/** Main line: the category, else the payee, else the kind (Transfer, EMI…), else "Uncategorised". */
export function historyTitle(t: Row, cat: Cat): string {
  return cat?.name || t.merchantName || specialKind(t) || 'Uncategorised';
}

/** Second line: note or payee (whichever the title does not already show) · pay method · source. */
export function historyDetail(t: Row, cat: Cat): string {
  const title = historyTitle(t, cat);
  const note = t.note?.trim() || null;
  const payee = t.merchantName && t.merchantName !== title ? t.merchantName : null;
  const method = t.payMethod && t.payMethod !== 'other' ? PAY_METHOD_LABELS[t.payMethod] : null;
  const source = SOURCE_SHORT[t.source] ?? null;
  return [note ?? payee, method, source].filter(Boolean).join(' · ');
}

/** Pure validation for the add/edit form, so it is unit-tested without rendering. */
import { isValidISODate } from '../../core/dates';
import { parseAmountToPaise } from '../../core/money';
import type { ForWhom } from '../../core/quicktag/for-whom';
import type { TxnFormValues } from '../../data/services/txn-actions';

export interface TxnFormDraft {
  direction: 'debit' | 'credit';
  kind: TxnFormValues['kind'];
  amountText: string;
  merchantName: string;
  categoryId: string | null;
  accountId: string | null;
  date: string;
  time: string;
  payMethod: TxnFormValues['payMethod'];
  note: string;
  tagsText: string;
  /** Who it was for (money spent only). */
  forWhom: ForWhom | null;
}

export type FormErrors = Partial<Record<'amount' | 'date' | 'time' | 'category', string>>;

export function parseTags(s: string): string[] {
  return s
    .split(/[\s,]+/)
    .map((x) => x.replace(/^#/, '').trim().toLowerCase())
    .filter(Boolean);
}

export function validateTxnForm(d: TxnFormDraft): { values: TxnFormValues | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const amount = parseAmountToPaise(d.amountText);
  if (amount == null || amount <= 0) errors.amount = 'Enter an amount, like 250 or 1,499.50';
  if (!isValidISODate(d.date)) errors.date = 'Use a date like 2026-12-06';
  if (d.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time)) errors.time = 'Use 24-hour time, like 18:30';
  if (d.direction === 'debit' && d.kind === 'expense' && !d.categoryId) errors.category = 'Pick a category';
  if (Object.keys(errors).length) return { values: null, errors };
  return {
    errors,
    values: {
      direction: d.direction,
      kind: d.kind,
      amount: amount!,
      merchantName: d.merchantName.trim(),
      categoryId: d.categoryId,
      accountId: d.accountId,
      date: d.date,
      time: d.time || null,
      payMethod: d.payMethod,
      note: d.note.trim(),
      tags: parseTags(d.tagsText),
      forWhom: d.direction === 'debit' ? d.forWhom : null,
    },
  };
}

/** Prefilled dispute notes for a double debit (CLAUDE.md §10.4). Copy/share only; the app never sends. */
import { formatDate } from '../dates';
import { formatINR } from '../money';

export interface DisputeDebit {
  date: string;
  time: string | null;
  amount: number;
  reference: string | null;
  channel: string;
}

export interface DisputeInput {
  obligationName: string;
  lender: string | null;
  dueDate: string;
  expected: number;
  debits: DisputeDebit[];
  accountLabel: string;
  loanRef?: string | null;
}

function lines(d: DisputeDebit[]): string {
  return d
    .map(
      (x, i) =>
        `${i + 1}. ${formatINR(x.amount)} on ${formatDate(x.date)}${x.time ? ` at ${x.time}` : ''} via ${x.channel}${x.reference ? `, ref ${x.reference}` : ''}`,
    )
    .join('\n');
}

export function lenderNote(i: DisputeInput): string {
  const extra = i.debits.reduce((s, d) => s + d.amount, 0) - i.expected;
  return [
    `Subject: Excess EMI debit for ${i.obligationName}${i.loanRef ? ` (loan ${i.loanRef})` : ''}`,
    '',
    'Hello,',
    '',
    `My EMI of ${formatINR(i.expected)} due on ${formatDate(i.dueDate)} was collected more than once from my account ${i.accountLabel}:`,
    lines(i.debits),
    '',
    `Please refund the excess ${formatINR(Math.max(extra, 0))} to the same account within 5 working days and confirm by reply.`,
    '',
    'Thank you',
  ].join('\n');
}

export function bankNote(i: DisputeInput): string {
  return [
    `Subject: Duplicate debit for ${i.lender ?? i.obligationName} on account ${i.accountLabel}`,
    '',
    'Hello,',
    '',
    `The following debits for one EMI of ${formatINR(i.expected)} (due ${formatDate(i.dueDate)}) went from my account:`,
    lines(i.debits),
    '',
    'Please raise a dispute for the duplicate mandate/AutoPay debit and reverse it, and share the complaint number.',
    '',
    'Thank you',
  ].join('\n');
}

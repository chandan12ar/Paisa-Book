/**
 * The ingest pipeline (CLAUDE.md §8): one message in, one decision out. Pure: the data layer supplies
 * the context (accounts, recent ledger rows, known hashes) and commits the decision in one transaction.
 */
import { rawHash } from '../hash';
import type { CaptureTags } from '../quicktag/tags';
import { analyse } from './analyse';
import {
  findMerge,
  findPossibleDuplicate,
  findRefundOriginal,
  findTransferPair,
  type Candidate,
  type LedgerRow,
} from './match';
import {
  guessIsPerson,
  looksLikeCardPayment,
  looksLikeSalary,
  merchantDisplay,
  merchantKey,
  payMethodFor,
  type PayMethod,
} from './normalise';
import type { BankId, Channel, MessageClass } from './types';

export type Source = 'sms' | 'notification' | 'paste' | 'file';
export type AccountType = 'savings' | 'current' | 'credit_card' | 'wallet' | 'cash';

export interface AccountRef {
  id: string;
  last4: string | null;
  bank: string;
  type: AccountType;
  archived?: boolean;
}

export interface PipelineInput {
  text: string;
  sender?: string | null;
  receivedAt: string; // ISO timestamp
  source: Source;
  /** What the user picked in the Shortcut (category, for whom, note), if anything. */
  tags?: CaptureTags | null;
}

export interface PipelineContext {
  accounts: AccountRef[];
  /** Ledger rows from roughly the last 45 days (refund window), newest first. */
  recent: LedgerRow[];
  hashSeen: (hash: string) => boolean;
}

export type TxnKind = 'expense' | 'income' | 'transfer' | 'refund' | 'card_payment';

export interface TxnDraft {
  date: string;
  time: string | null;
  amount: number;
  direction: 'debit' | 'credit';
  kind: TxnKind;
  payMethod: PayMethod;
  channel: Channel | null;
  merchantRaw: string | null;
  merchantName: string | null;
  merchantKey: string | null;
  vpa: string | null;
  reference: string | null;
  isPersonGuess: boolean | null;
  source: Source;
  bank: BankId | null;
}

export type AccountDecision =
  | { kind: 'existing'; id: string }
  | { kind: 'pending'; last4: string; bank: string; type: AccountType }
  | { kind: 'none' };

export type PipelineResult =
  | { status: 'duplicate'; rawHash: string }
  | { status: 'otp'; rawHash: string }
  | { status: 'ignored'; rawHash: string; cls: MessageClass }
  | { status: 'unrecognised'; rawHash: string }
  | { status: 'reminder'; rawHash: string }
  | { status: 'balance'; rawHash: string; account: AccountDecision; balancePaise: number; at: string }
  | {
      status: 'transaction';
      rawHash: string;
      draft: TxnDraft;
      account: AccountDecision;
      /** An existing row describing the same movement: enrich it instead of inserting. */
      mergeWithId: string | null;
      transferWithId: string | null;
      refundOfId: string | null;
      possibleDuplicateOfId: string | null;
      balance: { paise: number; at: string } | null;
      salaryLike: boolean;
      notes: string[];
    };

function resolveAccount(
  accounts: AccountRef[],
  last4: string | null,
  cardLast4: string | null,
  bank: BankId | null,
  direction: 'debit' | 'credit',
): AccountDecision {
  const live = accounts.filter((a) => !a.archived);
  const pick = (digits: string, types?: AccountType[]) => {
    const hits = live.filter((a) => a.last4 === digits && (!types || types.includes(a.type)));
    if (hits.length <= 1) return hits[0] ?? null;
    return hits.find((a) => bank && a.bank === bank) ?? hits[0]!;
  };
  if (cardLast4) {
    const card = pick(cardLast4, ['credit_card']);
    if (card) return { kind: 'existing', id: card.id };
  }
  if (last4) {
    const acc = pick(last4);
    if (acc) return { kind: 'existing', id: acc.id };
    if (direction === 'debit' || bank)
      return {
        kind: 'pending',
        last4,
        bank: bank && bank !== 'generic' && bank !== 'phonepe' ? bank : 'other',
        type: 'savings',
      };
  }
  if (cardLast4)
    return {
      kind: 'pending',
      last4: cardLast4,
      bank: bank && bank !== 'generic' ? bank : 'other',
      type: 'credit_card',
    };
  return { kind: 'none' };
}

export function runPipeline(input: PipelineInput, ctx: PipelineContext): PipelineResult {
  const hash = rawHash(input.text);
  if (ctx.hashSeen(hash)) return { status: 'duplicate', rawHash: hash };

  const a = analyse(input.text, input.receivedAt, input.sender ?? null);
  switch (a.cls) {
    case 'otp':
      return { status: 'otp', rawHash: hash };
    case 'promo':
    case 'failed':
      return { status: 'ignored', rawHash: hash, cls: a.cls };
    case 'reminder':
      return { status: 'reminder', rawHash: hash };
    case 'unrecognised':
      return { status: 'unrecognised', rawHash: hash };
    case 'balance':
      return {
        status: 'balance',
        rawHash: hash,
        account: a.balance!.accountLast4
          ? resolveAccount(ctx.accounts, a.balance!.accountLast4, null, null, 'credit')
          : { kind: 'none' },
        balancePaise: a.balance!.balancePaise,
        at: input.receivedAt,
      };
  }

  const p = a.parsed!;
  const account = resolveAccount(ctx.accounts, p.accountLast4, p.cardLast4, p.bankHint, p.direction);
  const accountId = account.kind === 'existing' ? account.id : null;
  const accountType = accountId ? ctx.accounts.find((x) => x.id === accountId)?.type : undefined;
  const key = merchantKey(p.merchantRaw, p.vpa);
  const notes: string[] = [];

  let kind: TxnKind = p.direction === 'debit' ? 'expense' : 'income';
  if (a.cls === 'refund') kind = 'refund';
  if (
    (p.direction === 'debit' && looksLikeCardPayment(input.text)) ||
    (p.direction === 'credit' && accountType === 'credit_card' && kind !== 'refund')
  ) {
    kind = 'card_payment';
  }

  const candidate: Candidate = {
    date: p.dateISO,
    time: p.time,
    amount: p.amountPaise,
    direction: p.direction,
    accountId,
    merchantKey: key,
    reference: p.reference,
  };
  const merge = findMerge(candidate, ctx.recent);
  const ownIds = new Set(ctx.accounts.filter((x) => x.type !== 'credit_card').map((x) => x.id));
  const transfer = !merge && kind !== 'refund' ? findTransferPair(candidate, ctx.recent, ownIds) : null;
  if (transfer) {
    kind = 'transfer';
    notes.push('Moved between your own accounts');
  }
  const refundOf = !merge && kind === 'refund' ? findRefundOriginal(candidate, ctx.recent) : null;
  if (kind === 'refund' && !refundOf) notes.push('Refund not linked yet');
  const dup = !merge && kind === 'expense' ? findPossibleDuplicate(candidate, ctx.recent) : null;
  if (dup) notes.push('Possible duplicate charge');
  if (account.kind === 'pending') notes.push(`New account ••${account.last4}`);

  return {
    status: 'transaction',
    rawHash: hash,
    draft: {
      date: p.dateISO,
      time: p.time,
      amount: p.amountPaise,
      direction: p.direction,
      kind,
      payMethod: payMethodFor(p.channel, p.cardLast4),
      channel: p.channel,
      merchantRaw: p.merchantRaw,
      merchantName: merchantDisplay(p.merchantRaw, p.vpa),
      merchantKey: key,
      vpa: p.vpa,
      reference: p.reference,
      isPersonGuess: guessIsPerson(p.merchantRaw, p.vpa),
      source: input.source,
      bank: p.bankHint,
    },
    account,
    mergeWithId: merge?.id ?? null,
    transferWithId: transfer?.id ?? null,
    refundOfId: refundOf?.id ?? null,
    possibleDuplicateOfId: dup?.id ?? null,
    balance:
      p.availableBalancePaise != null && account.kind !== 'none' && p.cardLast4 == null
        ? { paise: p.availableBalancePaise, at: input.receivedAt }
        : null,
    salaryLike: looksLikeSalary(input.text, p),
    notes,
  };
}

/** Split pasted text into messages: blank lines or "---" lines separate them. */
export function splitMessages(pasted: string): string[] {
  return pasted
    .replace(/\r\n/g, '\n')
    .split(/\n\s*(?:---+)?\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
}

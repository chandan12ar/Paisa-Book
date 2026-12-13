export type MessageClass =
  | 'otp'
  | 'promo'
  | 'reminder'
  | 'failed'
  | 'refund'
  | 'debit'
  | 'credit'
  | 'balance'
  | 'unrecognised';

export type Channel =
  | 'upi'
  | 'upi_autopay'
  | 'nach'
  | 'imps'
  | 'neft'
  | 'rtgs'
  | 'atm'
  | 'pos'
  | 'card'
  | 'netbanking';

export type BankId = 'unionbank' | 'icici' | 'hdfc' | 'sbi' | 'axis' | 'kotak' | 'phonepe' | 'generic';

export interface ParsedMessage {
  direction: 'debit' | 'credit';
  amountPaise: number;
  dateISO: string;
  time: string | null;
  accountLast4: string | null;
  cardLast4: string | null;
  bankHint: BankId | null;
  merchantRaw: string | null;
  vpa: string | null;
  reference: string | null;
  channel: Channel | null;
  availableBalancePaise: number | null;
}

/** What a bank profile may contribute; anything it leaves out comes from the generic parser. */
export type ProfileFields = Partial<Omit<ParsedMessage, 'bankHint'>>;

export interface BankProfile {
  id: BankId;
  /** Substrings of the SMS sender id (e.g. "VM-UNIONB"). */
  senderHints: string[];
  /** Bank names as they appear in message text. */
  nameHints: RegExp;
  /** Tried in order; the first that matches supplies fields. No match → generic only. */
  patterns: ((text: string) => ProfileFields | null)[];
}

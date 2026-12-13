import type { ISODate } from '../dates';

export type ObligationType = 'emi' | 'credit_card' | 'subscription' | 'bill' | 'rent' | 'sip';
export type Mandate = 'nach' | 'upi_autopay' | 'si_card' | 'manual';
export type InstalmentStatus = 'upcoming' | 'due' | 'paid' | 'missed' | 'double_debited' | 'skipped';

/** The fields of an obligation the EMI engine needs. Amounts in paise. */
export interface ObligationCore {
  id: string;
  type: ObligationType;
  name: string;
  lender: string | null;
  amount: number | null;
  dueDay: number;
  debitAccountId: string | null;
  mandate: Mandate;
  startDate: ISODate;
  endDate: ISODate | null;
  totalInstalments: number | null;
  principal: number | null;
  /** Hundredths of a percent a year: 1250 = 12.50%. */
  ratePct: number | null;
  matchKeywords: string[];
  remindDays: number[];
  graceDays: number;
  active: boolean;
}

export interface InstalmentCore {
  id: string;
  obligationId: string;
  dueDate: ISODate;
  amount: number | null;
  status: InstalmentStatus;
  paidTxnIds: string[];
}

/** A debit as the matcher sees it. `text` is merchant name + raw merchant text, lower-cased by the caller or not. */
export interface DebitCore {
  id: string;
  date: ISODate;
  time: string | null;
  amount: number;
  payMethod: string;
  accountId: string | null;
  text: string;
  reference?: string | null;
}

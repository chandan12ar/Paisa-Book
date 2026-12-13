/**
 * "Safe to spend today" (CLAUDE.md §11):
 * (own savings/current balances − bills and EMIs still due before the next salary − what is left of this
 * month's savings goal) ÷ days until the next salary, never below 0.
 * When no salary day is known, the period ends at the end of this month.
 */
import { diffDays, type ISODate } from '../dates';

export interface StsAccount {
  type: 'savings' | 'current' | 'credit_card' | 'wallet' | 'cash';
  isOwn: boolean;
  archived: boolean;
  lastBalance: number | null;
  lastBalanceAt: string | null;
}

export interface StsDue {
  dueDate: ISODate;
  amount: number | null;
  open: boolean;
}

export type SafeToSpend =
  | {
      status: 'ok';
      perDay: number;
      pool: number;
      balances: number;
      dues: number;
      savings: number;
      days: number;
      until: ISODate;
      basedOn: string;
      unknownDues: number;
    }
  | { status: 'no_balance' };

export function endOfMonth(today: ISODate): ISODate {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${today.slice(0, 7)}-${String(last).padStart(2, '0')}`;
}

export function safeToSpend(input: {
  today: ISODate;
  accounts: readonly StsAccount[];
  dues: readonly StsDue[];
  nextSalary: ISODate | null;
  savingsGoalLeft: number;
}): SafeToSpend {
  const usable = input.accounts.filter(
    (a) => a.isOwn && !a.archived && (a.type === 'savings' || a.type === 'current') && a.lastBalance != null,
  );
  if (usable.length === 0) return { status: 'no_balance' };
  const balances = usable.reduce((s, a) => s + (a.lastBalance ?? 0), 0);
  const basedOn =
    usable
      .map((a) => a.lastBalanceAt ?? '')
      .filter(Boolean)
      .sort()[0] ?? input.today;
  const until = input.nextSalary ?? endOfMonth(input.today);
  // Due on payday itself is covered by the salary only if it lands first; be cautious and count it.
  const inWindow = input.dues.filter((d) => d.open && d.dueDate >= input.today && d.dueDate <= until);
  const dues = inWindow.reduce((s, d) => s + (d.amount ?? 0), 0);
  const unknownDues = inWindow.filter((d) => d.amount == null).length;
  const savings = Math.max(0, input.savingsGoalLeft);
  const days = Math.max(1, diffDays(input.today, until));
  const pool = balances - dues - savings;
  return {
    status: 'ok',
    perDay: Math.max(0, Math.floor(pool / days)),
    pool,
    balances,
    dues,
    savings,
    days,
    until,
    basedOn,
    unknownDues,
  };
}

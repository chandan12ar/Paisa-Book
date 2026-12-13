/** Money to keep per account (CLAUDE.md §10.5). Pure. */
import { addDays, type ISODate } from '../dates';
import { addMonths, dueDateFor } from './schedule';

export interface IncomeSourceCore {
  expectedDay: number | null;
}

/** Next salary date strictly after today, from income sources with an expected day; null when none. */
export function nextSalaryDate(sources: IncomeSourceCore[], today: ISODate): ISODate | null {
  const days = sources.map((s) => s.expectedDay).filter((d): d is number => d != null && d >= 1 && d <= 31);
  if (!days.length) return null;
  const month = today.slice(0, 7);
  const dates = days
    .flatMap((d) => [dueDateFor(d, month), dueDateFor(d, addMonths(month, 1))])
    .filter((d) => d > today);
  return dates.sort()[0] ?? null;
}

export interface DueItem {
  obligationId: string;
  name: string;
  accountId: string | null;
  dueDate: ISODate;
  amount: number | null;
  status: string;
}

export interface AccountBalance {
  id: string;
  label: string;
  lastBalance: number | null;
  lastBalanceAt: string | null;
}

export interface AccountNeed {
  accountId: string;
  label: string;
  windowEnd: ISODate;
  required: number;
  available: number | null;
  balanceAt: string | null;
  status: 'ok' | 'short' | 'unknown';
  short: number;
  items: DueItem[];
  firstDue: ISODate;
}

/** Per account: what open obligations due in [today, next salary] (or 7 days) need vs. the last known balance. */
export function accountNeeds(
  items: DueItem[],
  accounts: AccountBalance[],
  today: ISODate,
  salary: ISODate | null,
): AccountNeed[] {
  const windowEnd = salary ?? addDays(today, 7);
  const byAcc = new Map<string, DueItem[]>();
  for (const it of items) {
    if (!it.accountId || it.amount == null) continue;
    if (it.status !== 'upcoming' && it.status !== 'due') continue;
    if (it.dueDate < today || it.dueDate > windowEnd) continue;
    byAcc.set(it.accountId, [...(byAcc.get(it.accountId) ?? []), it]);
  }
  const out: AccountNeed[] = [];
  for (const [accountId, list] of byAcc) {
    const acc = accounts.find((a) => a.id === accountId);
    const required = list.reduce((s, x) => s + (x.amount ?? 0), 0);
    const available = acc?.lastBalance ?? null;
    const short = available == null ? 0 : Math.max(0, required - available);
    out.push({
      accountId,
      label: acc?.label ?? 'Account',
      windowEnd,
      required,
      available,
      balanceAt: acc?.lastBalanceAt ?? null,
      status: available == null ? 'unknown' : short > 0 ? 'short' : 'ok',
      short,
      items: list.sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
      firstDue: list.map((x) => x.dueDate).sort()[0]!,
    });
  }
  return out.sort((a, b) => b.short - a.short || a.firstDue.localeCompare(b.firstDue));
}

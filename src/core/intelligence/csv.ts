/** The month's plan as a CSV, for a spreadsheet. Same working as the screen, one line per figure. */
import { toCsv } from '../export/csv';
import type { Advice } from './advice';
import type { MonthPlan } from './plan';

/** Rupees as a number, so a negative figure stays a number in the sheet (a '-' string would be neutralised). */
const rs = (p: number | null) => (p == null ? null : p / 100);

const TYPE_LABEL: Record<string, string> = {
  emi: 'EMI',
  bill: 'Bill',
  rent: 'Rent',
  subscription: 'Subscription',
  sip: 'SIP',
};

export function planToCsv(p: MonthPlan, advice: readonly Advice[]): string {
  const rows: (string | number | null)[][] = [];
  const add = (section: string, item: string, amount: number | null, note = '') =>
    rows.push([p.month, section, item, rs(amount), note]);

  add('Plan', 'Money for the month', p.money.amount, p.money.source);
  for (const l of p.commitments.lines)
    add(
      'Commitments',
      `${TYPE_LABEL[l.type] ?? l.type}: ${l.name}`,
      l.amount,
      `due ${l.dueDate}${l.paid ? ', paid' : ''}${l.counted ? '' : ' (not counted: already in everyday spending)'}`,
    );
  add('Plan', 'Commitments total', p.commitments.total);
  add('Plan', 'Savings goal left', p.savingsGoal);
  add('Plan', 'Everyday spending planned', p.everyday.need, `usual ${rs(p.everyday.usual)} (${p.everyday.source})`);
  add('Plan', 'Cushion', p.cushion);
  add('Plan', 'Free money', p.free);
  add('Repay', 'Owed to people', p.repay.owedTotal);
  for (const l of p.repay.lines)
    add(
      'Repay',
      l.person,
      l.pay,
      `owed ${rs(l.remaining)}${l.dueDate ? `, due ${l.dueDate}` : ''}${l.clears ? ', clears' : ''}`,
    );
  add(
    'Repay',
    'Pay this month',
    p.repay.thisMonth,
    p.repay.monthsToClear ? `${p.repay.monthsToClear} months to clear` : '',
  );
  add('This month', 'Earned', p.thisMonth.earned);
  add('This month', 'Spent', p.thisMonth.spent);
  add('This month', 'EMIs paid', p.thisMonth.emiPaid);
  add('This month', 'Kept', p.thisMonth.kept);
  for (const a of advice) add('Advice', a.title, a.saving, a.body);
  return toCsv(['Month', 'Section', 'Item', 'Amount (INR)', 'Note'], rows);
}

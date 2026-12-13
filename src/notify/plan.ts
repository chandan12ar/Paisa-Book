/**
 * Local notification plan (CLAUDE.md §12). Pure: builds the rolling window that the scheduler
 * hands to expo-notifications. iOS keeps at most 64 pending; we use ≤ 50.
 */
import { addDays, formatDateShort, type ISODate } from '../core/dates';
import { dayLabel } from '../core/format';
import { formatINR } from '../core/money';

export const MAX_SCHEDULED = 50;
export const WINDOW_DAYS = 60;

export interface NotifyPrefs {
  emiReminders: boolean;
  paid: boolean;
  missed: boolean;
  double: boolean;
  shortfall: boolean;
  weeklyReview: boolean;
  limits: boolean;
  quietStart: string; // "22:00"
  quietEnd: string; // "07:00"
}

export const DEFAULT_PREFS: NotifyPrefs = {
  emiReminders: true,
  paid: false,
  missed: true,
  double: true,
  shortfall: true,
  weeklyReview: true,
  limits: true,
  quietStart: '22:00',
  quietEnd: '07:00',
};

export interface DueReminderInput {
  instalmentId: string;
  name: string;
  amount: number | null;
  dueDate: ISODate;
  accountLabel: string | null;
  mandate: 'nach' | 'upi_autopay' | 'si_card' | 'manual';
  remindDays: number[];
}

export interface ShortfallInput {
  accountId: string;
  accountLabel: string;
  short: number;
  count: number;
  firstDue: ISODate;
}

export interface PlannedNote {
  key: string;
  at: Date;
  title: string;
  body: string;
  priority: number;
  url: string;
}

/** A wall-clock time in India as a Date. */
export function istAt(date: ISODate, hhmm: string): Date {
  return new Date(`${date}T${hhmm}:00+05:30`);
}

function istHHMM(d: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  }).format(d);
}
function istDate(d: Date): ISODate {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
}

/** Moves a time inside quiet hours to the end of quiet hours (07:00). */
export function outOfQuiet(at: Date, prefs: Pick<NotifyPrefs, 'quietStart' | 'quietEnd'>): Date {
  const t = istHHMM(at);
  const { quietStart: qs, quietEnd: qe } = prefs;
  const inQuiet = qs > qe ? t >= qs || t < qe : t >= qs && t < qe;
  if (!inQuiet) return at;
  const day = istDate(at);
  return istAt(t >= qs && qs > qe ? addDays(day, 1) : day, qe);
}

const money = (paise: number | null, hide: boolean) => (paise == null ? '' : hide ? '' : ` ${formatINR(paise)}`);
const auto = (m: DueReminderInput['mandate']) => m !== 'manual';

export function dueReminderText(
  r: DueReminderInput,
  daysBefore: number,
  hide: boolean,
  now: Date,
): { title: string; body: string } {
  const amt = money(r.amount, hide);
  const acc = r.accountLabel ? ` from ${r.accountLabel}` : '';
  if (hide) {
    const when = daysBefore === 0 ? 'today' : daysBefore === 1 ? 'tomorrow' : `on ${formatDateShort(r.dueDate)}`;
    return { title: `EMI due ${when}`, body: 'Open Paisa Book to see which one.' };
  }
  if (daysBefore === 0) {
    const body = [
      r.accountLabel ? `From ${r.accountLabel}.` : '',
      auto(r.mandate) ? "On AutoPay, so don't pay it manually." : 'Pay it today.',
    ]
      .filter(Boolean)
      .join(' ');
    return { title: `Due today: ${r.name}${amt}`, body };
  }
  if (daysBefore === 1) {
    return {
      title: `Tomorrow:${amt} ${r.name}${acc}`,
      body: auto(r.mandate) ? "On AutoPay, don't pay it manually." : 'Pay it today or tomorrow.',
    };
  }
  return {
    title: `${r.name} EMI${amt} due ${dayLabel(r.dueDate, now)}`,
    body: [r.accountLabel, auto(r.mandate) ? 'AutoPay' : 'Pay manually'].filter(Boolean).join(' · '),
  };
}

export interface PlanInput {
  now: Date;
  prefs: NotifyPrefs;
  hideAmounts: boolean;
  dues: DueReminderInput[];
  shortfalls: ShortfallInput[];
}

export function buildPlan(input: PlanInput): PlannedNote[] {
  const { now, prefs, hideAmounts: hide } = input;
  const today = istDate(now);
  const until = addDays(today, WINDOW_DAYS);
  const notes: PlannedNote[] = [];
  const push = (n: PlannedNote) => {
    const at = outOfQuiet(n.at, prefs);
    if (at.getTime() > now.getTime() && istDate(at) <= until) notes.push({ ...n, at });
  };

  if (prefs.shortfall) {
    for (const s of input.shortfalls) {
      if (s.short <= 0) continue;
      push({
        key: `shortfall:${s.accountId}:${s.firstDue}`,
        at: istAt(addDays(s.firstDue, -1), '09:00'),
        title: hide ? 'Top up an account before an EMI' : `Keep ${formatINR(s.short)} more in ${s.accountLabel}`,
        body: hide
          ? 'Open Paisa Book to see which one.'
          : `By ${formatDateShort(s.firstDue)} for ${s.count === 1 ? '1 EMI' : `${s.count} EMIs`}.`,
        priority: 1,
        url: '/emis',
      });
    }
  }

  if (prefs.emiReminders) {
    for (const d of input.dues) {
      for (const before of [...new Set(d.remindDays)].sort((a, b) => a - b)) {
        const text = dueReminderText(d, before, hide, istAt(addDays(d.dueDate, -before), '09:00'));
        push({
          key: `due:${d.instalmentId}:T-${before}`,
          at: istAt(addDays(d.dueDate, -before), '09:00'),
          ...text,
          priority: before === 0 ? 2 : before === 1 ? 3 : 4,
          url: '/emis',
        });
      }
      if (auto(d.mandate)) {
        push({
          key: `evening:${d.instalmentId}`,
          at: istAt(d.dueDate, '20:00'),
          title: hide ? 'Did your EMI go through?' : `Did ${d.name} go through?`,
          body: 'Open Paisa Book so it can check for the debit message.',
          priority: 2,
          url: '/emis',
        });
      }
    }
  }

  if (prefs.weeklyReview) {
    // next Sundays at 20:00
    for (let d = today; d <= until; d = addDays(d, 1)) {
      if (new Date(`${d}T12:00:00+05:30`).getUTCDay() !== 0) continue;
      push({
        key: `weekly:${d}`,
        at: istAt(d, '20:00'),
        title: 'Your week in money',
        body: 'A 1-minute look at what went out and what is coming.',
        priority: 5,
        url: '/weekly',
      });
    }
  }

  return notes
    .sort((a, b) => a.priority - b.priority || a.at.getTime() - b.at.getTime())
    .slice(0, MAX_SCHEDULED)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Immediate alerts that depend on fresh data; the caller dedupes through alerts_log by `key`. */
export interface ImmediateAlert {
  key: string;
  type: 'double' | 'missed' | 'paid' | 'shortfall' | 'price';
  title: string;
  body: string;
  url: string;
}

export function doubleAlert(
  a: {
    instalmentId: string;
    name: string;
    amount: number | null;
    times: { time: string | null; channel: string }[];
    accountLabel: string | null;
  },
  hide: boolean,
): ImmediateAlert {
  const how = a.times.map((t) => [t.time, t.channel].filter(Boolean).join(' ')).join(', ');
  return {
    key: `double:${a.instalmentId}`,
    type: 'double',
    title: hide ? 'Possible double EMI' : `Possible double EMI: ${a.name}${money(a.amount, false)} taken twice`,
    body: hide
      ? 'Tap for details and a dispute note.'
      : `${how}${a.accountLabel ? ` · ${a.accountLabel}` : ''}. Tap for a dispute note.`,
    url: '/emis',
  };
}

export function missedAlert(
  a: { instalmentId: string; name: string; dueDate: ISODate },
  hide: boolean,
): ImmediateAlert {
  return {
    key: `missed:${a.instalmentId}`,
    type: 'missed',
    title: hide ? 'An EMI debit is missing' : `No debit seen for ${a.name} (due ${formatDateShort(a.dueDate)})`,
    body: 'Check with the lender, or mark it paid if you paid another way.',
    url: '/emis',
  };
}

export function paidAlert(
  a: { instalmentId: string; name: string; amount: number | null },
  hide: boolean,
): ImmediateAlert {
  return {
    key: `paid:${a.instalmentId}`,
    type: 'paid',
    title: `${a.name}${money(a.amount, hide)} paid ✓`,
    body: hide ? 'EMI paid.' : 'Matched to the debit message.',
    url: '/emis',
  };
}

/** Add/edit EMI form: draft strings → validated ObligationInput (pure, tested). */
import { isValidISODate, type ISODate } from '../../core/dates';
import { defaultKeywords } from '../../core/emi/match';
import { addMonths } from '../../core/emi/schedule';
import type { Mandate, ObligationType } from '../../core/emi/types';
import { parseAmountToPaise } from '../../core/money';
import type { ObligationInput } from '../../data/repos/obligations';

export interface EmiDraft {
  type: ObligationType;
  name: string;
  lender: string;
  amount: string;
  dueDay: string;
  accountId: string | null;
  mandate: Mandate;
  startMonth: string; // YYYY-MM
  lengthMode: 'count' | 'end' | 'open';
  count: string;
  endMonth: string; // YYYY-MM
  principal: string;
  rate: string; // "12.5"
  keywords: string;
  remind: number[];
  graceDays: string;
  notes: string;
}

export function emptyEmiDraft(today: ISODate): EmiDraft {
  return {
    type: 'emi',
    name: '',
    lender: '',
    amount: '',
    dueDay: '',
    accountId: null,
    mandate: 'nach',
    startMonth: today.slice(0, 7),
    lengthMode: 'count',
    count: '',
    endMonth: '',
    principal: '',
    rate: '',
    keywords: '',
    remind: [3, 1, 0],
    graceDays: '2',
    notes: '',
  };
}

export type EmiErrors = Partial<Record<keyof EmiDraft, string>>;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function validateEmiDraft(d: EmiDraft): { values: ObligationInput | null; errors: EmiErrors } {
  const errors: EmiErrors = {};
  const name = d.name.trim();
  if (!name) errors.name = 'Give it a name, like "Bike loan".';
  const amount = d.amount.trim() ? parseAmountToPaise(d.amount) : null;
  if (d.type !== 'credit_card' && (amount == null || amount <= 0)) errors.amount = 'Enter the monthly amount.';
  if (amount != null && amount <= 0) errors.amount = 'Amount must be more than zero.';
  const dueDay = Number(d.dueDay);
  if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) errors.dueDay = 'Pick a day from 1 to 31.';
  if (!MONTH_RE.test(d.startMonth) || !isValidISODate(`${d.startMonth}-01`))
    errors.startMonth = 'Use the month of the first EMI, like 2026-10.';
  let totalInstalments: number | null = null;
  let endDate: ISODate | null = null;
  if (d.lengthMode === 'count') {
    totalInstalments = Number(d.count);
    if (!Number.isInteger(totalInstalments) || totalInstalments < 1 || totalInstalments > 600) {
      errors.count = 'How many EMIs in total? 1 to 600.';
      totalInstalments = null;
    }
  } else if (d.lengthMode === 'end') {
    if (!MONTH_RE.test(d.endMonth)) errors.endMonth = 'Use the month of the last EMI, like 2027-03.';
    else if (d.endMonth < d.startMonth) errors.endMonth = 'The last EMI is before the first.';
    else endDate = `${d.endMonth}-31` as ISODate;
  }
  const principal = d.principal.trim() ? parseAmountToPaise(d.principal) : null;
  if (d.principal.trim() && (principal == null || principal <= 0))
    errors.principal = 'Enter the loan amount, or leave it empty.';
  let ratePct: number | null = null;
  if (d.rate.trim()) {
    const r = Number(d.rate.replace('%', '').trim());
    if (!Number.isFinite(r) || r < 0 || r > 60) errors.rate = 'Yearly rate between 0 and 60%, or leave it empty.';
    else ratePct = Math.round(r * 100);
  }
  const grace = Number(d.graceDays);
  if (!Number.isInteger(grace) || grace < 0 || grace > 15) errors.graceDays = '0 to 15 days.';
  if (Object.keys(errors).length) return { values: null, errors };
  const typed = d.keywords
    .split(',')
    .map((k) => k.trim().toLowerCase())
    .filter((k) => k.length >= 3);
  return {
    errors,
    values: {
      type: d.type,
      name,
      lender: d.lender.trim() || null,
      amount,
      dueDay,
      debitAccountId: d.accountId,
      mandate: d.mandate,
      startDate: `${d.startMonth}-01`,
      // "end" mode stores the last day the EMI can fall on; the schedule clamps per month.
      endDate: endDate ? lastDayOf(d.endMonth) : null,
      totalInstalments,
      principal,
      ratePct,
      matchKeywords: typed.length ? typed : defaultKeywords(name, d.lender.trim() || null),
      remindDays: [...new Set(d.remind)].sort((a, b) => b - a),
      graceDays: grace,
      notes: d.notes.trim() || null,
    },
  };
}

function lastDayOf(month: string): ISODate {
  const next = addMonths(month, 1);
  const [y, m] = next.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1, 0));
  return `${month}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

/** Fill a draft back from a saved obligation (for edit). */
export function draftFromObligation(o: ObligationInput): EmiDraft {
  return {
    type: o.type,
    name: o.name,
    lender: o.lender ?? '',
    amount: o.amount != null ? String(o.amount / 100) : '',
    dueDay: String(o.dueDay),
    accountId: o.debitAccountId,
    mandate: o.mandate,
    startMonth: o.startDate.slice(0, 7),
    lengthMode: o.totalInstalments != null ? 'count' : o.endDate ? 'end' : 'open',
    count: o.totalInstalments != null ? String(o.totalInstalments) : '',
    endMonth: o.endDate ? o.endDate.slice(0, 7) : '',
    principal: o.principal != null ? String(o.principal / 100) : '',
    rate: o.ratePct != null ? String(o.ratePct / 100) : '',
    keywords: o.matchKeywords.join(', '),
    remind: o.remindDays,
    graceDays: String(o.graceDays),
    notes: o.notes ?? '',
  };
}

import type { DebitCore, InstalmentCore, ObligationCore } from '../../../src/core/emi/types';

export const obl = (p: Partial<ObligationCore> = {}): ObligationCore => ({
  id: 'o1',
  type: 'emi',
  name: 'Snapmint',
  lender: 'Snapmint Financial',
  amount: 149900,
  dueDay: 3,
  debitAccountId: 'acc_union',
  mandate: 'nach',
  startDate: '2026-10-01',
  endDate: null,
  totalInstalments: 6,
  principal: null,
  ratePct: null,
  matchKeywords: [],
  remindDays: [3, 1, 0],
  graceDays: 2,
  active: true,
  ...p,
});

export const inst = (p: Partial<InstalmentCore> = {}): InstalmentCore => ({
  id: 'i_dec',
  obligationId: 'o1',
  dueDate: '2026-12-03',
  amount: 149900,
  status: 'upcoming',
  paidTxnIds: [],
  ...p,
});

export const debit = (p: Partial<DebitCore> = {}): DebitCore => ({
  id: 't1',
  date: '2026-12-03',
  time: '15:18',
  amount: 149900,
  payMethod: 'nach',
  accountId: 'acc_union',
  text: 'ACH D- SNAPMINT FINANCIAL',
  reference: 'TEST0001',
  ...p,
});

import { render, screen } from '@testing-library/react-native';

import Emis from '../../src/app/emis';
import type { InstalmentView, ObligationView } from '../../src/data/repos/obligations';
import type { EmiOverview } from '../../src/data/services/emi';

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, Stack: { Screen: () => null } }));
jest.mock('../../src/hooks/useAccounts', () => ({
  useAccounts: () => ({
    list: [],
    byId: new Map([['acc_1', { id: 'acc_1', label: 'Union ••0012', type: 'savings' }]]),
    reload: jest.fn(),
  }),
}));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: () => ({}) }));
jest.mock('../../src/notify/scheduler', () => ({
  notificationsAllowed: async () => true,
  requestNotificationPermission: jest.fn(),
  syncNotifications: jest.fn(),
}));
const mockOverview = { current: null as unknown };
const mockInsts = { current: [] as unknown[] };
jest.mock('../../src/data/services/emi', () => ({
  emiOverview: async () => mockOverview.current,
  emiSuggestions: async () => ({ suggestions: [], priceChanges: [] }),
  dismissSuggestion: jest.fn(),
}));
jest.mock('../../src/data/repos/obligations', () => ({ listInstalments: async () => mockInsts.current }));

const obligation = (p: Partial<ObligationView>): ObligationView => ({
  id: 'bike',
  type: 'emi',
  name: 'Bike loan',
  lender: 'TEST Finance',
  amount: 234000,
  dueDay: 5,
  debitAccountId: 'acc_1',
  mandate: 'nach',
  startDate: '2026-06-05',
  endDate: null,
  totalInstalments: 12,
  principal: null,
  ratePct: null,
  matchKeywords: [],
  remindDays: [3, 1],
  graceDays: 2,
  active: true,
  notes: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  ...p,
});
const inst = (p: Partial<InstalmentView>): InstalmentView =>
  ({
    id: 'i1',
    obligationId: 'bike',
    dueDate: '2026-12-05',
    amount: 234000,
    status: 'paid',
    paidTxnIds: ['t1'],
    note: null,
    resolvedAt: null,
    ...p,
  }) as InstalmentView;

const bike = obligation({});
const music = obligation({
  id: 'music',
  type: 'subscription',
  name: 'Music app',
  lender: null,
  amount: 11900,
  dueDay: 20,
  totalInstalments: null,
});

function overview(p: Partial<EmiOverview> = {}): EmiOverview {
  return {
    today: '2026-12-13',
    month: { paid: 234000, due: 11900, total: 245900, paidCount: 1, count: 2 },
    next: {
      obligation: music,
      instalment: inst({
        id: 'i2',
        obligationId: 'music',
        dueDate: '2026-12-20',
        amount: 11900,
        status: 'upcoming',
        paidTxnIds: [],
      }),
    },
    alerts: [],
    upcoming: [],
    needs: [],
    salary: null,
    cards: [
      { obligation: bike, next: null, paidCount: 7, total: 12, problem: null },
      { obligation: music, next: null, paidCount: 3, total: null, problem: null },
    ],
    ...p,
  };
}

describe('EMIs tab', () => {
  test('hero, loan progress, timeline, outflow chart and bills with yearly cost', async () => {
    mockOverview.current = overview();
    mockInsts.current = [
      inst({}),
      inst({
        id: 'i2',
        obligationId: 'music',
        dueDate: '2026-12-20',
        amount: 11900,
        status: 'upcoming',
        paidTxnIds: [],
      }),
      inst({ id: 'i3', dueDate: '2027-01-05', status: 'upcoming', paidTxnIds: [] }),
    ];
    await render(<Emis />);
    expect(await screen.findByText('EMIs this month · December 2026')).toBeTruthy();
    expect(screen.getByText('Paid so far')).toBeTruthy();
    expect(screen.getByText('Still due')).toBeTruthy();
    expect(screen.getByText('20 Dec')).toBeTruthy(); // next due
    // Loan card: 7 of 12 paid, 5 × ₹2,340 left, last EMI May 2027.
    expect(screen.getByText('7 of 12 paid')).toBeTruthy();
    expect(screen.getByText('₹11,700 left, ends May 2027')).toBeTruthy();
    // Timeline for this month and next.
    expect(screen.getByText('Due in December 2026')).toBeTruthy();
    expect(screen.getByText('Next month · January 2027')).toBeTruthy();
    // Outflow chart and when the loan finishes.
    expect(screen.getByText('When your EMIs go down')).toBeTruthy();
    expect(screen.getByText('Bike loan ends in May 2027')).toBeTruthy();
    // Bills and subscriptions with their yearly cost.
    expect(screen.getByText('Bills and subscriptions')).toBeTruthy();
    expect(screen.getAllByText(/₹1,428 a year/).length).toBeGreaterThan(0);
  });

  test('empty state offers Add EMI', async () => {
    mockOverview.current = overview({ cards: [], next: null });
    mockInsts.current = [];
    await render(<Emis />);
    expect(await screen.findByText('No EMIs yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add EMI' })).toBeTruthy();
  });
});

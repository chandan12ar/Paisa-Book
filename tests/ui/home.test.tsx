import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Home from '../../src/app/(tabs)/index';
import type { TxnView } from '../../src/data/repos/transactions';
import { useMonthStore } from '../../src/state/month-store';
import { useUiStore } from '../../src/state/ui-store';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  return { ...actual, useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }) };
});
// Today is fixed at 13 December 2026 (IST) for the whole screen: the month store, the maths and the labels.
jest.mock('../../src/core/dates', () => ({
  ...jest.requireActual('../../src/core/dates'),
  todayIST: () => '2026-12-13',
}));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn(() => ({})) }));
jest.mock('../../src/data/repos/settings', () => ({
  setJson: jest.fn(async () => undefined),
  SETTING_KEYS: { onboardingDone: 'onboarding_done' },
}));

const mockTxns: Partial<TxnView>[] = [
  { id: 'd1', date: '2026-12-02', amount: 100_000, direction: 'debit', kind: 'expense', categoryId: 'cat_food_self' },
  { id: 'd2', date: '2026-12-10', amount: 50_000, direction: 'debit', kind: 'expense', categoryId: 'cat_travel' },
  { id: 'd3', date: '2026-12-05', amount: 5_000_000, direction: 'credit', kind: 'income', categoryId: null },
  { id: 'n1', date: '2026-11-03', amount: 60_000, direction: 'debit', kind: 'expense', categoryId: 'cat_food_self' },
  { id: 'n2', date: '2026-11-25', amount: 40_000, direction: 'debit', kind: 'expense', categoryId: 'cat_food_self' },
];
jest.mock('../../src/data/repos/transactions', () => ({
  listTxns: jest.fn(async (_ctx: unknown, f: { from: string; to: string }) =>
    mockTxns
      .map((t) => ({ excludedFromSpend: false, deletedAt: null, accountId: null, ...t }))
      .filter((t) => t.date! >= f.from && t.date! <= f.to)
      .sort((a, b) => b.date!.localeCompare(a.date!)),
  ),
  countNeedsReview: jest.fn(async () => 0),
  countsAsSpend: (t: { direction: string; kind: string; excludedFromSpend: boolean; deletedAt: string | null }) =>
    t.direction === 'debit' && t.kind === 'expense' && !t.excludedFromSpend && !t.deletedAt,
}));
jest.mock('../../src/data/services/home', () => ({
  homeMoney: jest.fn(async () => ({
    sts: { status: 'no_balance' },
    wallet: { month: '2026-12', base: null, carried: 0, total: null, spent: 150_000, left: null, rollover: false },
    next7: [],
    dueThisMonth: [
      {
        id: 'i1',
        obligationId: 'o1',
        name: 'Bike loan',
        dueDate: '2026-12-20',
        amount: 300_000,
        type: 'emi',
        accountId: null,
      },
    ],
    backupDue: false,
    savingsGoal: 0,
    limits: [],
    setup: { balance: true, payday: true, entries: true, hidden: true },
  })),
  monthWallet: jest.fn(async (_ctx: unknown, month: string) => ({
    month,
    base: null,
    carried: 0,
    total: null,
    spent: 0,
    left: null,
    rollover: false,
  })),
}));
jest.mock('../../src/relay/manager', () => ({
  loadRelayState: jest.fn(async () => ({ paired: true, url: null, ingestToken: null, pairedAt: null })),
  relayHealth: jest.fn(async () => ({ lastSync: null, lastMessage: null, lastError: null })),
}));
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({
    list: [],
    byId: new Map([
      ['cat_food_self', { id: 'cat_food_self', name: 'Food', color: '#e76624', emoji: '', hidden: false }],
      ['cat_travel', { id: 'cat_travel', name: 'Travel', color: '#338ced', emoji: '', hidden: false }],
    ]),
  }),
}));
jest.mock('../../src/hooks/useAccounts', () => ({
  useAccounts: () => ({ list: [], byId: new Map(), reload: jest.fn() }),
}));
jest.mock('../../src/features/quicktag/useUntaggedCount', () => ({ useUntaggedCount: () => 2 }));
// TxnRow is restyled elsewhere; Home only needs to place one row per entry.
jest.mock('../../src/features/txn/TxnRow', () => {
  const { Text } = jest.requireActual('react-native');
  return { TxnRow: ({ txn }: { txn: { id: string } }) => <Text>{`row ${txn.id}`}</Text> };
});

describe('Home, month by month', () => {
  beforeEach(() => {
    useMonthStore.setState({ month: null });
    useUiStore.setState({ privacyMode: false });
  });

  test('shows this month: spent, the comparison, left after dues, and the latest entries', async () => {
    await render(<Home />);
    expect(await screen.findByText('Spent in December')).toBeTruthy();
    expect(screen.getByText('December 2026')).toBeTruthy();
    // The hero reads the amount with what it is; the donut's centre shows the same total.
    expect(screen.getByLabelText(/^Spent in December 2026, 1,500 rupees\. 150 percent more/)).toBeTruthy();
    expect(screen.getAllByText('₹1,500').length).toBeGreaterThanOrEqual(1);
    // ₹1,500 so far against ₹600 by the 13th of November.
    expect(screen.getByText('150% vs the same days of November')).toBeTruthy();
    // ₹50,000 received − ₹1,500 spent − ₹3,000 EMI still due.
    expect(screen.getByLabelText(/^Left, 45,500 rupees/)).toBeTruthy();
    expect(screen.getByText('Bike loan')).toBeTruthy();
    expect(screen.getByText('row d1')).toBeTruthy();
    expect(screen.getByLabelText('Quick tag, 2 waiting')).toBeTruthy();
    expect(screen.queryByTestId('home-skeleton')).toBeNull();
  });

  test('switching to the previous month changes the label and every number', async () => {
    await render(<Home />);
    await screen.findByText('Spent in December');
    await fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('Spent in November')).toBeTruthy();
    expect(screen.getByText('November 2026')).toBeTruthy();
    // The title names the month when it is not this month.
    expect(screen.getByText('November')).toBeTruthy();
    expect(screen.getByLabelText(/^Spent in November 2026, 1,000 rupees$/)).toBeTruthy();
    expect(screen.getByText('Nothing recorded in October to compare with')).toBeTruthy();
    // Dues belong to this month only.
    expect(screen.queryByText('Bike loan')).toBeNull();
    expect(screen.getByText('row n2')).toBeTruthy();
    expect(screen.queryByText('row d1')).toBeNull();
  });

  test('a category in Where it went opens Activity filtered to it', async () => {
    await render(<Home />);
    await screen.findByText('Spent in December');
    await fireEvent.press(screen.getByLabelText('Food, 1,000 rupees, 67 percent'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/activity', params: { category: 'cat_food_self' } });
  });

  test('an empty past month says nothing was recorded', async () => {
    useMonthStore.setState({ month: '2026-09' });
    await render(<Home />);
    expect(await screen.findByText('Nothing recorded in September')).toBeTruthy();
    expect(screen.getByText('Spent in September')).toBeTruthy();
    expect(screen.queryByText('Paste bank messages')).toBeNull();
  });

  test('privacy mode hides the hero amounts and never reads them out', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<Home />);
    await screen.findByText('Spent in December');
    expect(screen.queryByText('₹1,500')).toBeNull();
    expect(screen.getByLabelText(/^Spent in December 2026, amount hidden/)).toBeTruthy();
    expect(screen.getByLabelText('Hide amounts')).toBeTruthy();
  });
});

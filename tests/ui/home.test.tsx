import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { Alert } from 'react-native';

import Dashboard from '../../src/app/(tabs)/index';
import { monthWallet } from '../../src/data/services/home';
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
jest.mock('../../src/data/repos/money', () => ({ setBudget: jest.fn(async () => undefined) }));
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
jest.mock('../../src/data/services/daily-save', () => ({
  loadDailySave: jest.fn(async () => ({ target: 100_00, days: { '2026-12-11': 100_00, '2026-12-12': 50_00 } })),
  saveForDay: jest.fn(async () => undefined),
  setDailyTarget: jest.fn(async () => undefined),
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

const wallet = (month: string, total: number | null, spent = 0) => ({
  month,
  base: total,
  carried: 0,
  total,
  spent,
  left: total == null ? null : total - spent,
  rollover: false,
});

describe('Dashboard, month by month', () => {
  beforeEach(() => {
    useMonthStore.setState({ month: null });
    useUiStore.setState({ privacyMode: false });
    jest.mocked(router.push).mockClear();
    jest.mocked(monthWallet).mockImplementation(async (_ctx, month) => wallet(month, null));
  });

  test('shows this month as tiles, a heat map, the category share and insights', async () => {
    await render(<Dashboard />);
    expect(await screen.findByText('Dashboard')).toBeTruthy();
    expect(screen.getByText('December 2026')).toBeTruthy();
    // No budget yet: the card invites one.
    expect(screen.getByText('Set a monthly budget')).toBeTruthy();
    // ₹1,500 so far against ₹600 by the 13th of November; ₹1,500 ÷ 13 days.
    expect(screen.getByLabelText('Spent, ₹1,500')).toBeTruthy();
    expect(screen.getByText('↑150% vs Nov')).toBeTruthy();
    expect(screen.getByLabelText('Per day, ₹115')).toBeTruthy();
    expect(screen.getByText('13 days')).toBeTruthy();
    // Heat map: today outlined, the future greyed out.
    expect(screen.getByLabelText('Wednesday 2, spent 1,000 rupees')).toBeTruthy();
    expect(screen.getByLabelText('Sunday 13, today, nothing spent')).toBeTruthy();
    // Where it went vs last month: Food is level with November, Travel is new.
    expect(screen.getByLabelText('Food, 1,000 rupees, 0 percent less than November')).toBeTruthy();
    expect(screen.getByLabelText('Travel, 500 rupees, nothing in November')).toBeTruthy();
    expect(screen.getByLabelText(/^Biggest expense, ₹1,000/)).toBeTruthy();
    // The EMI due in 7 days is the reminder at the top, with the days left (and not repeated in Coming up).
    expect(screen.getByText('Pay ₹3,000 for Bike loan')).toBeTruthy();
    expect(screen.getByText('7 days left')).toBeTruthy();
    expect(screen.queryByText('Bike loan')).toBeNull();
    expect(screen.queryByTestId('home-skeleton')).toBeNull();
  });

  test('the daily saving card shows the streak and saves today with one tap', async () => {
    await render(<Dashboard />);
    await screen.findByText('Save a little every day');
    // Saved on the 11th and 12th: a 2-day streak, still open today.
    expect(screen.getByLabelText('2 day streak')).toBeTruthy();
    expect(screen.getByText('₹150 this month')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('daily-save-button'));
    const { saveForDay } = jest.requireMock('../../src/data/services/daily-save') as { saveForDay: jest.Mock };
    expect(saveForDay).toHaveBeenCalledWith(expect.anything(), '2026-12-13', 100_00, '2026-12-13');
  });

  test('tapping a day lists its entries', async () => {
    await render(<Dashboard />);
    await screen.findByText('Dashboard');
    expect(screen.queryByTestId('dashboard-day')).toBeNull();
    await fireEvent.press(screen.getByTestId('heat-day-10'));
    expect(screen.getByTestId('dashboard-day')).toBeTruthy();
    expect(screen.getAllByText('Travel').length).toBeGreaterThanOrEqual(1);
    await fireEvent.press(screen.getByLabelText('Travel, 500 rupees'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/txn/[id]', params: { id: 'd2' } });
  });

  test('the budget card shows total, spent, left and the pace, and opens the editor', async () => {
    jest.mocked(monthWallet).mockImplementation(async (_ctx, month) => wallet(month, 3_000_000, 150_000));
    const prompt = jest.spyOn(Alert, 'prompt').mockImplementation(() => undefined);
    await render(<Dashboard />);
    await screen.findByText('Dashboard');
    expect(screen.getByText('₹30,000')).toBeTruthy();
    expect(screen.getByText('₹28,500')).toBeTruthy();
    expect(screen.getByText('5% used')).toBeTruthy();
    expect(screen.getByTestId('budget-even-marker')).toBeTruthy();
    expect(screen.getByText('Per day so far')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Budget 30,000 rupees, spent 1,500 rupees, 28,500 rupees left/));
    expect(prompt).toHaveBeenCalledWith(
      'Monthly budget',
      expect.any(String),
      expect.any(Array),
      'plain-text',
      '30000',
      'decimal-pad',
    );
    prompt.mockRestore();
  });

  test('a category row opens History filtered to it, and the shortcuts open Intelligence and EMIs', async () => {
    await render(<Dashboard />);
    await screen.findByText('Dashboard');
    await fireEvent.press(screen.getByLabelText('Food, 1,000 rupees, 67 percent'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/activity', params: { category: 'cat_food_self' } });
    await fireEvent.press(screen.getByLabelText('Open Intelligence'));
    expect(router.push).toHaveBeenCalledWith('/insights');
    await fireEvent.press(screen.getByLabelText('Open EMIs and bills'));
    expect(router.push).toHaveBeenCalledWith('/emis');
  });

  test("switching to the previous month changes every number and drops this month's dues", async () => {
    await render(<Dashboard />);
    await screen.findByText('Dashboard');
    await fireEvent.press(screen.getByLabelText('Previous month'));
    expect(await screen.findByText('November 2026')).toBeTruthy();
    expect(screen.getByLabelText('Spent, ₹1,000')).toBeTruthy();
    expect(screen.queryByText('Bike loan')).toBeNull();
    expect(screen.queryByTestId('budget-even-marker')).toBeNull();
  });

  test('an empty past month says nothing was recorded', async () => {
    useMonthStore.setState({ month: '2026-09' });
    await render(<Dashboard />);
    expect(await screen.findByText('Nothing recorded in September')).toBeTruthy();
  });

  test('privacy mode hides the amounts and never reads them out', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<Dashboard />);
    await screen.findByText('Dashboard');
    expect(screen.queryByText('₹1,500')).toBeNull();
    expect(screen.getByLabelText('Spent, ₹••••')).toBeTruthy();
    expect(screen.getByLabelText('Wednesday 2, spent hidden')).toBeTruthy();
    expect(screen.getByLabelText('Hide amounts')).toBeTruthy();
  });
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { MonthPlan } from '../../src/core/intelligence/plan';
import { setRepayStrategy } from '../../src/data/services/intelligence';
import { Breakdown } from '../../src/features/insights/Breakdown';
import { PlanView } from '../../src/features/intelligence/PlanView';
import { useUiStore } from '../../src/state/ui-store';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('expo-file-system', () => ({ File: jest.fn(), Paths: { cache: 'cache' } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn(() => ({})) }));
jest.mock('../../src/data/services/intelligence', () => ({
  loadPlan: jest.fn(),
  setPlanMoney: jest.fn(async () => undefined),
  setRepayStrategy: jest.fn(async () => undefined),
}));
jest.mock('../../src/data/repos/obligations', () => ({ listObligations: jest.fn(async () => []) }));
jest.mock('../../src/data/repos/transactions', () => ({
  listTxns: jest.fn(async () => []),
  countsAsSpend: jest.fn(() => true),
}));
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({ list: [], byId: new Map() }),
}));

const mockReload = jest.fn();
let mockResult: { data: unknown; loading: boolean; error: string | null; reload: () => void } = {
  data: undefined,
  loading: true,
  error: null,
  reload: mockReload,
};
jest.mock('../../src/hooks/useData', () => ({ useData: () => mockResult }));

function makePlan(over: Partial<MonthPlan> = {}): MonthPlan {
  return {
    month: '2026-12',
    today: '2026-12-13',
    daysElapsed: 13,
    daysInMonth: 31,
    daysLeft: 18,
    money: { amount: 5_000_000, source: 'set' },
    commitments: {
      emis: 800_000,
      bills: 0,
      subscriptions: 0,
      sips: 0,
      total: 800_000,
      unknownAmounts: 0,
      lines: [],
    },
    savingsGoal: 0,
    everyday: {
      usual: 1_800_000,
      need: 2_000_000,
      source: 'average',
      monthsUsed: 3,
      soFar: 900_000,
      left: 1_100_000,
      perDayLeft: 61_100,
    },
    cushion: 250_000,
    free: 1_950_000,
    repay: {
      strategy: 'share',
      owedTotal: 3_000_000,
      available: 1_950_000,
      thisMonth: 1_500_000,
      lines: [
        {
          id: 'd1',
          person: 'Test Friend',
          remaining: 3_000_000,
          pay: 1_500_000,
          dueDate: null,
          overdue: false,
          dueThisMonth: false,
          clears: false,
        },
      ],
      monthsToClear: 2,
      scenarios: [{ months: 1, monthly: 3_000_000, fits: false }],
      urgentShort: 0,
    },
    lent: { total: 0, overdue: [] },
    thisMonth: { earned: 5_000_000, spent: 1_700_000, emiPaid: 800_000, kept: 2_500_000, projectedSpend: 3_000_000 },
    budget: { amount: null, projected: 0, perDayLeft: null },
    flags: [
      {
        categoryId: 'cat_food_self',
        name: 'Food',
        emoji: '🍜',
        spent: 600_000,
        projected: 900_000,
        usual: 500_000,
        limit: null,
        reason: 'above_usual',
        excess: 400_000,
      },
    ],
    smallFood: { count: 0, total: 0 },
    merchantJumps: [],
    forWhom: { byWho: [], notable: [] },
    ...over,
  };
}

const withData = (data: unknown, error: string | null = null) => {
  mockResult = { data, loading: false, error, reload: mockReload };
};

interface JsonNode {
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
}

/** Every accessibility label and every piece of visible text in the rendered tree. */
function collect(root: unknown) {
  const node = root as JsonNode | JsonNode[] | null;
  const labels: string[] = [];
  const texts: string[] = [];
  const walk = (n: JsonNode | string) => {
    if (typeof n === 'string') {
      texts.push(n);
      return;
    }
    const label = n.props.accessibilityLabel;
    if (typeof label === 'string') labels.push(label);
    for (const c of n.children ?? []) walk(c);
  };
  for (const n of Array.isArray(node) ? node : node ? [node] : []) walk(n);
  return { labels, texts };
}

describe('Plan hero', () => {
  beforeEach(() => {
    useUiStore.setState({ privacyMode: false });
    mockReload.mockClear();
  });

  test('answers saved, overspending and owed at a glance', async () => {
    withData(makePlan());
    await render(<PlanView />);
    expect(screen.getByText('You can pay back this month')).toBeTruthy();
    // The amount is read together with what it is.
    expect(screen.getByLabelText('You can pay back this month, 15,000 rupees')).toBeTruthy();
    expect(screen.getByLabelText('Saved this month, 25,000 rupees')).toBeTruthy();
    expect(screen.getByLabelText('Overspending: Food, 4,000 rupees more than usual')).toBeTruthy();
    expect(screen.getByText('+₹4,000')).toBeTruthy();
    expect(screen.getByLabelText('Owed, 30,000 rupees, pay 15,000 rupees now')).toBeTruthy();
    expect(screen.getByText('pay ₹15,000 now')).toBeTruthy();
  });

  test('shows Short, On track and nothing owed', async () => {
    withData(
      makePlan({
        thisMonth: { earned: 1_000_000, spent: 1_500_000, emiPaid: 0, kept: -500_000, projectedSpend: 0 },
        flags: [],
        repay: { ...makePlan().repay, owedTotal: 0, thisMonth: 0, lines: [], scenarios: [] },
      }),
    );
    await render(<PlanView />);
    expect(screen.getByLabelText('Short this month, 5,000 rupees')).toBeTruthy();
    expect(screen.getByText('On track')).toBeTruthy();
    expect(screen.getByLabelText('Owed: nothing')).toBeTruthy();
    expect(screen.getByText('Free after everything')).toBeTruthy();
  });

  test('owing money with nothing spare shows no ₹0 and points to the advice', async () => {
    withData(makePlan({ repay: { ...makePlan().repay, thisMonth: 0, monthsToClear: null } }));
    await render(<PlanView />);
    expect(screen.getByText('Nothing spare to pay back yet')).toBeTruthy();
    expect(screen.queryByText('₹0')).toBeNull();
    expect(screen.getByText(/advice below/)).toBeTruthy();
  });

  test('says Saved, not Kept, in this month so far', async () => {
    withData(makePlan());
    await render(<PlanView />);
    expect(screen.getByText('EMIs paid this month are counted in Saved, not in Spent.')).toBeTruthy();
    expect(screen.queryByText('Kept')).toBeNull();
  });

  test('each line of the working is one stop that reads its sign, amount and note', async () => {
    withData(makePlan());
    await render(<PlanView />);
    expect(screen.getByLabelText('minus EMIs and loans, 8,000 rupees')).toBeTruthy();
    expect(
      screen.getByLabelText(
        "minus Everyday spending, 20,000 rupees, This month's pace, above your usual 18,000 rupees",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('equals Free to pay people back, 19,500 rupees')).toBeTruthy();
  });
});

describe('Plan in privacy mode', () => {
  beforeEach(() => useUiStore.setState({ privacyMode: true }));

  test('shows no amounts and never reads the mask aloud', async () => {
    withData(makePlan());
    await render(<PlanView />);
    const { labels, texts } = collect(screen.toJSON());
    expect(labels.length).toBeGreaterThan(10);
    expect(texts).toContain('₹••••');
    expect(texts.join(' ')).not.toMatch(/₹\s?\d/);
    for (const l of labels) {
      expect(l).not.toContain('₹••••');
      expect(l).not.toMatch(/₹\s?\d|\d rupees/);
    }
    expect(screen.getByLabelText('You can pay back this month, amount hidden')).toBeTruthy();
    expect(screen.getByLabelText('Saved this month, hidden')).toBeTruthy();
    expect(screen.getByLabelText('minus EMIs and loans, hidden')).toBeTruthy();
  });
});

describe('Plan loading, errors and saving', () => {
  beforeEach(() => useUiStore.setState({ privacyMode: false }));

  test('shows skeleton cards while loading', async () => {
    mockResult = { data: undefined, loading: true, error: null, reload: mockReload };
    await render(<PlanView />);
    expect(screen.getByTestId('skeleton')).toBeTruthy();
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });

  test('an error offers Try again, which reloads', async () => {
    mockReload.mockClear();
    withData(undefined, 'Could not load this.');
    await render(<PlanView />);
    expect(screen.queryByText(/Pull to try again/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  test('a repayment choice that fails to save goes back on screen', async () => {
    jest.mocked(setRepayStrategy).mockRejectedValueOnce(new Error('disk'));
    withData(makePlan());
    await render(<PlanView />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Smallest first' }));
    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Share it out' }).props.accessibilityState).toMatchObject({
        checked: true,
      }),
    );
  });
});

describe('Breakdown', () => {
  beforeEach(() => useUiStore.setState({ privacyMode: false }));

  test('shows skeleton cards under the month switcher while loading', async () => {
    mockResult = { data: undefined, loading: true, error: null, reload: mockReload };
    await render(<Breakdown />);
    expect(screen.getByRole('button', { name: 'Previous month' })).toBeTruthy();
    expect(screen.getByTestId('skeleton')).toBeTruthy();
  });

  test('an error offers Try again', async () => {
    mockReload.mockClear();
    withData(undefined, 'Could not load this.');
    await render(<Breakdown />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  test('the empty state says it fills in as entries arrive', async () => {
    withData({ ins: {}, subs: [], any: false });
    await render(<Breakdown />);
    expect(screen.getByText('This fills in as entries arrive. Paste a few bank messages to start.')).toBeTruthy();
  });
});

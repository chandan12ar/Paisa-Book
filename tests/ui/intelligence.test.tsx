import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import Intelligence from '../../src/app/(tabs)/insights';
import { loadIntelligence, type IntelligenceData } from '../../src/features/insights/load';
import { useMonthStore } from '../../src/state/month-store';
import { useUiStore } from '../../src/state/ui-store';
import type { RepoCtx } from '../../src/data/types';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../../src/features/intelligence/PlanView', () => ({
  PlanView: () => {
    const { Text: T } = jest.requireActual('react-native');
    return <T>Plan view here</T>;
  },
}));

type Row = Record<string, unknown>;
let mockTxns: Row[] = [];
jest.mock('../../src/data/repos/transactions', () => ({
  listTxns: jest.fn(async () => mockTxns),
  countsAsSpend: (t: { direction: string; kind: string }) =>
    t.direction === 'debit' && !['transfer', 'emi', 'lend_out', 'lend_in', 'card_payment', 'ignored'].includes(t.kind),
}));
jest.mock('../../src/data/repos/obligations', () => ({
  listObligations: jest.fn(async () => [
    { id: 'o1', type: 'emi', name: 'Test Loan', amount: 500_000, active: true },
    { id: 'o2', type: 'subscription', name: 'Test AI Pro', amount: 200_000, active: true },
  ]),
  listInstalments: jest.fn(async () => [
    { id: 'i1', obligationId: 'o1', dueDate: '2026-12-20', amount: 500_000, status: 'upcoming', paidTxnIds: [] },
  ]),
}));
jest.mock('../../src/data/repos/money', () => ({
  listLends: jest.fn(async () => [
    {
      id: 'l1',
      person: 'Test Friend',
      direction: 'out',
      amount: 300_000,
      repaid: 0,
      date: '2026-11-01',
      dueDate: null,
      settledAt: null,
      note: null,
      payments: [],
    },
  ]),
  listGoals: jest.fn(async () => [
    {
      id: 'g1',
      name: 'Test goal',
      target: 1,
      dueDate: null,
      archived: false,
      saved: 0,
      payments: [{ id: 'p', amount: 400_000, date: '2026-12-02' }],
    },
  ]),
}));
jest.mock('../../src/data/repos/categories', () => ({
  listCategories: jest.fn(async () => [
    { id: 'cat_food_self', name: 'Food – Self', color: '#FF9F0A', group: 'Food & Drink', monthlyLimit: 300_000 },
    { id: 'cat_shopping', name: 'Shopping', color: '#FF375F', group: 'Lifestyle', monthlyLimit: null },
    { id: 'cat_savings', name: 'Savings / Investment', color: '#34C759', group: 'Money', monthlyLimit: null },
  ]),
}));

const mockReload = jest.fn();
let mockState: { data: IntelligenceData | undefined; loading: boolean; error: string | null; reload: () => void };
jest.mock('../../src/features/insights/useIntelligence', () => ({
  useIntelligence: () => mockState,
  usePlanAdviceData: () => ({ data: null, loading: false, error: null, reload: () => undefined }),
}));

let n = 0;
const tx = (o: Row): Row => ({
  id: `t${++n}`,
  date: '2026-12-05',
  time: null,
  amount: 10_000,
  direction: 'debit',
  kind: 'expense',
  categoryId: 'cat_shopping',
  merchantId: 'm1',
  merchantName: 'Test Shop',
  isPerson: false,
  emiInstalmentId: null,
  forWhom: null,
  ...o,
});

async function fixture(): Promise<IntelligenceData> {
  mockTxns = [
    tx({
      date: '2026-12-01',
      amount: 5_000_000,
      direction: 'credit',
      kind: 'income',
      categoryId: null,
      merchantId: null,
    }),
    ...[2, 4, 6, 8, 10].map((d) =>
      tx({
        date: `2026-12-${String(d).padStart(2, '0')}`,
        amount: 45_000,
        categoryId: 'cat_food_self',
        merchantId: 'sw',
        merchantName: 'Swiggy',
        forWhom: 'self',
      }),
    ),
    tx({ date: '2026-12-03', amount: 250_000, merchantName: 'Test Store', merchantId: 'ts' }),
    tx({
      date: '2026-12-07',
      amount: 200_000,
      categoryId: 'cat_savings',
      merchantName: 'Test Broker',
      merchantId: 'tb',
    }),
    tx({
      date: '2026-12-05',
      amount: 120_000,
      merchantId: 'pf',
      merchantName: 'Test Friend',
      isPerson: true,
      categoryId: null,
    }),
    tx({ date: '2026-11-10', amount: 900_000, merchantName: 'Test Store', merchantId: 'ts' }),
    tx({
      date: '2026-11-01',
      amount: 5_000_000,
      direction: 'credit',
      kind: 'income',
      categoryId: null,
      merchantId: null,
    }),
    tx({ date: '2026-12-05', amount: 500_000, kind: 'emi', categoryId: null, merchantId: null }),
  ];
  return loadIntelligence({} as RepoCtx, '2026-12', '2026-12-13');
}

interface JsonNode {
  props: Record<string, unknown>;
  children: (JsonNode | string)[] | null;
}
function collect(root: unknown) {
  const node = root as JsonNode | JsonNode[] | null;
  const labels: string[] = [];
  const texts: string[] = [];
  const walk = (x: JsonNode | string) => {
    if (typeof x === 'string') return void texts.push(x);
    if (typeof x.props.accessibilityLabel === 'string') labels.push(x.props.accessibilityLabel);
    for (const c of x.children ?? []) walk(c);
  };
  for (const x of Array.isArray(node) ? node : node ? [node] : []) walk(x);
  return { labels, texts };
}

let data: IntelligenceData;
beforeAll(async () => {
  data = await fixture();
});

beforeEach(() => {
  useUiStore.setState({ privacyMode: false });
  useMonthStore.setState({ month: '2026-12' });
  mockState = { data, loading: false, error: null, reload: mockReload };
  jest.mocked(router.push).mockClear();
});

describe('Intelligence sections', () => {
  test('opens on Overview and each section button shows its own section', async () => {
    await render(<Intelligence />);
    expect(screen.getByText('December 2026 at a glance')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Overview' }).props.accessibilityState).toMatchObject({ selected: true });

    const cases: [string, string][] = [
      ['Spending', 'Where your money went in December 2026'],
      ['People', 'Money with people in December 2026'],
      ['Trends', 'Your last 12 months'],
      ['Payees', 'Where you paid most in December 2026'],
      ['Plan', 'Plan for December 2026'],
    ];
    for (const [tab, title] of cases) {
      await fireEvent.press(screen.getByRole('tab', { name: tab }));
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByRole('tab', { name: tab }).props.accessibilityState).toMatchObject({ selected: true });
      expect(screen.queryByText('December 2026 at a glance')).toBeNull();
    }
    expect(screen.getByText('Plan view here')).toBeTruthy();
  });

  test('remembers the last section when the tab comes back', async () => {
    const first = await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Trends' }));
    await first.unmount();
    await render(<Intelligence />);
    expect(screen.getByText('Your last 12 months')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Overview' }));
  });
});

describe('Overview', () => {
  test('left this month with its working, invested, and what was spotted', async () => {
    await render(<Intelligence />);
    // 50,000 in − 7,950 spent − (5,000 EMI paid + 5,000 still due) = 32,050.
    expect(screen.getByLabelText('Left this month, 32,050 rupees')).toBeTruthy();
    expect(screen.getByLabelText('Income, 50,000 rupees')).toBeTruthy();
    expect(screen.getByLabelText('minus Spent, 7,950 rupees')).toBeTruthy();
    expect(
      screen.getByLabelText('minus EMIs and bills, 10,000 rupees: 5,000 rupees paid, 5,000 rupees still due'),
    ).toBeTruthy();
    expect(screen.getByLabelText(/^Invested and saved, 6,000 rupees, 12 percent of income/)).toBeTruthy();
    expect(screen.getByText('5 food delivery orders this month')).toBeTruthy();
    expect(screen.getByText('Money lent, not back yet')).toBeTruthy();
  });

  test('See entries opens Activity on that category', async () => {
    await render(<Intelligence />);
    await fireEvent.press(screen.getAllByRole('button', { name: 'See entries' })[0]!);
    expect(router.push).toHaveBeenCalledWith({ pathname: '/activity', params: { category: 'cat_food_self' } });
  });

  test('privacy mode shows no amounts and never reads the mask aloud', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<Intelligence />);
    const { labels, texts } = collect(screen.toJSON());
    expect(texts).toContain('₹••••');
    expect(texts.join(' ').replace(/₹200/g, '')).not.toMatch(/₹\s?\d/);
    for (const l of labels) {
      expect(l).not.toContain('₹••••');
      expect(l).not.toMatch(/\d rupees/);
    }
  });
});

describe('Spending', () => {
  test('tapping a category row opens its entries', async () => {
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Spending' }));
    await fireEvent.press(screen.getByRole('button', { name: /^Shopping, 2,500 rupees, \d+% · 1 entry/ }));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/activity', params: { category: 'cat_shopping' } });
    expect(screen.getAllByText('₹2,250 of ₹3,000 limit').length).toBe(1);
  });
});

describe('People, Trends and Payees', () => {
  test('people show net and what is still owed', async () => {
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'People' }));
    expect(
      screen.getByLabelText('Test Friend: paid 1,200 rupees, owes you 3,000 rupees. Net this month out 1,200 rupees'),
    ).toBeTruthy();
    expect(screen.getByLabelText('People owe you, 3,000 rupees')).toBeTruthy();
  });

  test('tapping a month on the 12-month chart opens that month', async () => {
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Trends' }));
    await fireEvent.press(screen.getByRole('button', { name: /^November 2026: Spent 9,000 rupees/ }));
    expect(useMonthStore.getState().month).toBe('2026-11');
  });

  test('payees show visits and the one paid most often', async () => {
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Payees' }));
    expect(screen.getByText('You paid Swiggy 5 times this month, about ₹450 a visit, ₹2,250 in all.')).toBeTruthy();
    expect(screen.getByText('5 visits · avg ₹450')).toBeTruthy();
  });
});

describe('loading, errors and empty', () => {
  test('skeleton while loading', async () => {
    mockState = { data: undefined, loading: true, error: null, reload: mockReload };
    await render(<Intelligence />);
    expect(screen.getByTestId('skeleton')).toBeTruthy();
  });

  test('an error offers Try again', async () => {
    mockReload.mockClear();
    mockState = { data: undefined, loading: false, error: 'x', reload: mockReload };
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(mockReload).toHaveBeenCalledTimes(1);
  });

  test('a month with no entries says so', async () => {
    mockState = { ...mockState, data: { ...data, anyMonth: false } };
    await render(<Intelligence />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Overview' }));
    expect(screen.getByText('Nothing recorded in December 2026')).toBeTruthy();
  });

  test('a brand new ledger points to pasting messages', async () => {
    mockState = { ...mockState, data: { ...data, anyEver: false } };
    await render(<Intelligence />);
    expect(screen.getByText('This fills in as entries arrive. Paste a few bank messages to start.')).toBeTruthy();
  });
});

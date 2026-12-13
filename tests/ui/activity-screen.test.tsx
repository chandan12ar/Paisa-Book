import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import History from '../../src/app/(tabs)/activity';
import { monthLabel } from '../../src/core/dates';
import { addMonths } from '../../src/core/emi/schedule';
import { dayLabel } from '../../src/core/format';
import { listTxns, restoreTxn } from '../../src/data/repos/transactions';
import { deleteTxn } from '../../src/data/services/txn-actions';
import { currentMonth, useMonthStore } from '../../src/state/month-store';
import { useToastStore } from '../../src/state/toast-store';
import { useUiStore } from '../../src/state/ui-store';

let mockParams: Record<string, string> = {};
const mockCats = [
  { id: 'cat_food', name: 'Food', color: '#FF9F0A', hidden: false },
  { id: 'cat_travel', name: 'Travel', color: '#0A84FF', hidden: false },
];
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
// FlashList ships ESM that this Jest setup does not transform: stand in a plain list with the same props.
jest.mock('@shopify/flash-list', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    FlashList: ({
      data,
      renderItem,
      keyExtractor,
      ListHeaderComponent,
      ListEmptyComponent,
    }: {
      data: unknown[];
      renderItem: (a: { item: unknown; index: number }) => React.ReactElement;
      keyExtractor: (i: unknown) => string;
      ListHeaderComponent?: React.ReactElement;
      ListEmptyComponent?: React.ReactElement | null;
    }) => (
      <View testID="flash-list">
        {ListHeaderComponent}
        {data.length
          ? data.map((item, index) => <View key={keyExtractor(item)}>{renderItem({ item, index })}</View>)
          : ListEmptyComponent}
      </View>
    ),
  };
});
jest.mock('react-native-safe-area-context', () => {
  const actual = jest.requireActual('react-native-safe-area-context');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    ...actual,
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
  };
});
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => undefined) }));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn(() => ({})) }));
jest.mock('../../src/data/services/txn-actions', () => ({
  deleteTxn: jest.fn(async () => undefined),
  deleteTxns: jest.fn(),
  recategoriseMany: jest.fn(),
  restoreTxns: jest.fn(),
}));
jest.mock('../../src/data/repos/transactions', () => ({
  listTxns: jest.fn(async () => []),
  restoreTxn: jest.fn(async () => undefined),
  countsAsSpend: (t: { direction: string; kind: string; excludedFromSpend: boolean }) =>
    t.direction === 'debit' && t.kind === 'expense' && !t.excludedFromSpend,
}));
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({ list: mockCats, byId: new Map(mockCats.map((c) => [c.id, c])) }),
}));
jest.mock('../../src/hooks/useAccounts', () => ({
  useAccounts: () => ({ list: [], byId: new Map(), reload: jest.fn() }),
}));
jest.mock('../../src/features/quicktag/useUntaggedCount', () => ({ useUntaggedCount: () => 0 }));
// A real-enough useData: runs the loader and re-runs it when its deps change.
jest.mock('../../src/hooks/useData', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return {
    useData: (loader: (ctx: object) => Promise<unknown>, deps: unknown[] = []) => {
      const [data, setData] = React.useState<unknown>(undefined);
      React.useEffect(() => {
        let alive = true;
        void loader({}).then((d) => alive && setData(d));
        return () => {
          alive = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, deps);
      return { data, loading: data === undefined, error: null, reload: jest.fn() };
    },
  };
});

const mockList = listTxns as jest.Mock;
const one = {
  id: 't1',
  date: '2020-01-02',
  time: '10:00',
  amount: 10_000,
  direction: 'debit',
  kind: 'expense',
  accountId: null,
  merchantName: 'Test Shop',
  source: 'sms',
  categoryId: null,
  payMethod: 'upi',
  note: null,
  merchantRaw: null,
  tags: [],
  reviewStatus: 'ok',
  excludedFromSpend: false,
  forWhom: null,
  deletedAt: null,
};

beforeEach(() => {
  mockParams = {};
  useUiStore.setState({ privacyMode: false });
  useToastStore.setState({ toast: null });
  (deleteTxn as jest.Mock).mockClear();
  (restoreTxn as jest.Mock).mockClear();
  useMonthStore.setState({ month: null });
  mockList.mockReset();
  // Something exists (so the month view shows), but nothing in the months on screen.
  mockList.mockImplementation(async (_ctx: unknown, f: { limit?: number } = {}) => (f.limit ? [one] : []));
});

describe('History screen', () => {
  test('shows the month and moves to the previous one', async () => {
    const now = currentMonth();
    const before = addMonths(now, -1);
    await render(<History />);
    await waitFor(() => expect(screen.getByText(monthLabel(now))).toBeTruthy());
    expect(mockList).toHaveBeenCalledWith(expect.anything(), { from: `${now}-01`, to: `${now}-31` });
    expect(screen.getByText('History')).toBeTruthy();
    expect(await screen.findByText(`Nothing in ${monthLabel(now)}`)).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Previous month'));
    });
    await waitFor(() => expect(screen.getByText(monthLabel(before))).toBeTruthy());
    expect(mockList).toHaveBeenCalledWith(expect.anything(), { from: `${before}-01`, to: `${before}-31` });
  });

  test('searching offers all time, which loads every month', async () => {
    await render(<History />);
    await waitFor(() => expect(screen.getByLabelText('Search transactions')).toBeTruthy());
    expect(screen.queryByLabelText('All time')).toBeNull();
    await act(async () => {
      fireEvent.changeText(screen.getByLabelText('Search transactions'), 'shop');
    });
    await act(async () => {
      fireEvent.press(screen.getByLabelText('All time'));
    });
    await waitFor(() => expect(mockList).toHaveBeenCalledWith(expect.anything(), {}));
  });

  test('a category link from Home shows only that category, with a chip to remove it', async () => {
    const now = currentMonth();
    mockParams = { category: 'cat_travel' };
    mockList.mockImplementation(async () => [
      { ...one, id: 'a', date: `${now}-02`, merchantName: 'Test Cab', categoryId: 'cat_travel', amount: 30_000 },
      { ...one, id: 'b', date: `${now}-02`, merchantName: 'Test Cafe', categoryId: 'cat_food' },
    ]);
    await render(<History />);
    expect(within(await screen.findByTestId('history-row-a')).getByText('Travel')).toBeTruthy();
    expect(screen.getByText('Test Cab · UPI · SMS')).toBeTruthy();
    expect(screen.queryByText('Test Cafe · UPI · SMS')).toBeNull();
    expect(screen.getByLabelText('1 entry')).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Category Travel. Remove this filter'));
    });
    expect(await screen.findByText('Test Cafe · UPI · SMS')).toBeTruthy();
    expect(screen.getByLabelText('2 entries')).toBeTruthy();
  });

  test("groups entries by day, newest first, with each day's spend and the month tiles", async () => {
    const now = currentMonth();
    mockList.mockImplementation(async () => [
      { ...one, id: 'a', date: `${now}-05`, categoryId: 'cat_food', amount: 12_000 },
      { ...one, id: 'b', date: `${now}-05`, categoryId: 'cat_travel', amount: 30_000, note: 'Test ride' },
      {
        ...one,
        id: 'c',
        date: `${now}-05`,
        direction: 'credit',
        kind: 'income',
        amount: 50_000,
        merchantName: 'Test Payer',
      },
      {
        ...one,
        id: 'd',
        date: `${now}-01`,
        categoryId: null,
        merchantName: null,
        amount: 5_000,
        reviewStatus: 'needs_review',
      },
    ]);
    await render(<History />);
    const later = await screen.findByTestId(`day-header-${now}-05`);
    const earlier = screen.getByTestId(`day-header-${now}-01`);
    // Day label on the left, that day's spending (not money received) on the right.
    expect(within(later).getByText(dayLabel(`${now}-05`))).toBeTruthy();
    expect(within(later).getByText('₹420')).toBeTruthy();
    expect(within(earlier).getByText('₹50')).toBeTruthy();
    // Rows: category as the main line, received money signed, no-category falls back to Uncategorised.
    expect(screen.getByText('Test ride · UPI · SMS')).toBeTruthy();
    expect(within(screen.getByTestId('history-row-c')).getByText('+₹500')).toBeTruthy();
    expect(screen.getByText('Uncategorised')).toBeTruthy();
    expect(screen.getAllByTestId('history-review-dot')).toHaveLength(1);
    // Summary tiles.
    expect(screen.getByLabelText('Spent, 470 rupees')).toBeTruthy();
    expect(screen.getByLabelText('Received, 500 rupees')).toBeTruthy();
    expect(screen.getByLabelText('4 entries')).toBeTruthy();
    // Newest day first.
    expect(screen.getAllByTestId(/^day-header-/).map((n) => n.props.testID as string)).toEqual([
      `day-header-${now}-05`,
      `day-header-${now}-01`,
    ]);
  });

  test('tapping a row opens it', async () => {
    const { router } = jest.requireMock<{ router: { push: jest.Mock } }>('expo-router');
    router.push.mockClear();
    const now = currentMonth();
    mockList.mockImplementation(async () => [{ ...one, id: 'a', date: `${now}-03`, categoryId: 'cat_food' }]);
    await render(<History />);
    await act(async () => {
      fireEvent.press(await screen.findByTestId('history-row-a'));
    });
    expect(router.push).toHaveBeenCalledWith({ pathname: '/txn/[id]', params: { id: 'a' } });
  });

  test('the trash button asks first, deletes, and offers Undo', async () => {
    const now = currentMonth();
    mockList.mockImplementation(async () => [{ ...one, id: 'a', date: `${now}-03`, categoryId: 'cat_food' }]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<History />);
    await act(async () => {
      fireEvent.press(await screen.findByLabelText('Delete Food ₹100'));
    });
    expect(alert).toHaveBeenCalledTimes(1);
    expect(deleteTxn).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2] as AlertButton[];
    expect(buttons.map((b) => b.style)).toEqual(['cancel', 'destructive']);
    await act(async () => {
      buttons[1]!.onPress?.();
    });
    await waitFor(() => expect(deleteTxn).toHaveBeenCalledWith(expect.anything(), 'a'));
    await waitFor(() => expect(useToastStore.getState().toast?.message).toBe('Entry deleted'));
    const toast = useToastStore.getState().toast!;
    expect(toast.actionLabel).toBe('Undo');
    await act(async () => {
      toast.onAction?.();
    });
    expect(restoreTxn).toHaveBeenCalledWith(expect.anything(), 'a');
    alert.mockRestore();
  });

  test('privacy mode hides amounts on rows and in the delete label', async () => {
    useUiStore.setState({ privacyMode: true });
    const now = currentMonth();
    mockList.mockImplementation(async () => [{ ...one, id: 'a', date: `${now}-03`, categoryId: 'cat_food' }]);
    await render(<History />);
    expect(await screen.findByLabelText('Delete Food amount hidden')).toBeTruthy();
    expect(screen.queryByText('₹100')).toBeNull();
  });
});

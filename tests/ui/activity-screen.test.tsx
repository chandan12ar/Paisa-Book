import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import Activity from '../../src/app/(tabs)/activity';
import { monthLabel } from '../../src/core/dates';
import { addMonths } from '../../src/core/emi/schedule';
import { listTxns } from '../../src/data/repos/transactions';
import { currentMonth, useMonthStore } from '../../src/state/month-store';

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
  deleteTxns: jest.fn(),
  recategoriseMany: jest.fn(),
  restoreTxns: jest.fn(),
}));
jest.mock('../../src/data/repos/transactions', () => ({
  listTxns: jest.fn(async () => []),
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
  useMonthStore.setState({ month: null });
  mockList.mockReset();
  // Something exists (so the month view shows), but nothing in the months on screen.
  mockList.mockImplementation(async (_ctx: unknown, f: { limit?: number } = {}) => (f.limit ? [one] : []));
});

describe('Activity screen', () => {
  test('shows the month and moves to the previous one', async () => {
    const now = currentMonth();
    const before = addMonths(now, -1);
    await render(<Activity />);
    await waitFor(() => expect(screen.getByText(monthLabel(now))).toBeTruthy());
    expect(mockList).toHaveBeenCalledWith(expect.anything(), { from: `${now}-01`, to: `${now}-31` });
    expect(await screen.findByText(`Nothing recorded in ${monthLabel(now)}`)).toBeTruthy();

    await act(async () => {
      fireEvent.press(screen.getByLabelText('Previous month'));
    });
    await waitFor(() => expect(screen.getByText(monthLabel(before))).toBeTruthy());
    expect(mockList).toHaveBeenCalledWith(expect.anything(), { from: `${before}-01`, to: `${before}-31` });
  });

  test('searching offers all time, which loads every month', async () => {
    await render(<Activity />);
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
    await render(<Activity />);
    expect(await screen.findByText('Test Cab')).toBeTruthy();
    expect(screen.queryByText('Test Cafe')).toBeNull();
    expect(screen.getByLabelText(/1 entry$/)).toBeTruthy();
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Category Travel. Remove this filter'));
    });
    expect(await screen.findByText('Test Cafe')).toBeTruthy();
    expect(screen.getByLabelText(/2 entries$/)).toBeTruthy();
  });
});

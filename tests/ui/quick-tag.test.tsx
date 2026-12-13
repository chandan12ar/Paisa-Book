import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { QuickTagSheet } from '../../src/features/quicktag/QuickTagSheet';
import { useUiStore } from '../../src/state/ui-store';

const cat = (id: string, name: string, emoji: string) => ({
  id,
  name,
  emoji,
  color: '#FF9F0A',
  hidden: false,
  group: 'Food & Drink',
  isBuiltIn: true,
  sortOrder: 10,
  monthlyLimit: null,
});
const mockCats = [
  cat('cat_food_self', 'Food – Self', '🍜'),
  cat('cat_food_family', 'Food – Family', '🍛'),
  cat('cat_food_friends', 'Food – Friends', '🍕'),
  cat('cat_travel', 'Travel', '🚕'),
  cat('cat_gifts', 'Gifts', '🎁'),
];
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({ list: mockCats, byId: new Map(mockCats.map((c) => [c.id, c])) }),
}));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn(() => ({})) }));

const txn = (id: string, amount: number, merchantName: string) => ({
  id,
  date: '2026-12-13',
  time: '13:05',
  amount,
  direction: 'debit',
  kind: 'expense',
  merchantName,
  merchantRaw: null,
  merchantId: `m_${id}`,
  categoryId: 'cat_food_self',
  note: null,
  forWhom: null,
  taggedAt: null,
  deletedAt: null,
});
const mockTxns: Record<string, ReturnType<typeof txn>> = {
  t1: txn('t1', 64000, 'Test Cafe'),
  t2: txn('t2', 9900, 'Test Cabs'),
  t3: txn('t3', 1500, 'Test Shop'),
};
const mockSave = jest.fn(async (..._a: unknown[]) => undefined);
const mockSkip = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../../src/data/repos/transactions', () => ({
  getTxn: jest.fn(async (_ctx: unknown, id: string) => mockTxns[id] ?? null),
}));
jest.mock('../../src/data/services/quick-tag', () => ({
  quickTagSuggestion: jest.fn(async (_ctx: unknown, t: { categoryId: string }) => ({
    categoryId: t.categoryId,
    forWhom: 'self',
    fromMemory: false,
  })),
  recentCategoryIds: jest.fn(async () => ['cat_travel']),
  saveQuickTag: (...a: unknown[]) => mockSave(...a),
  skipQuickTags: (...a: unknown[]) => mockSkip(...a),
}));

describe('Quick tag sheet', () => {
  beforeEach(() => {
    mockSave.mockClear();
    mockSkip.mockClear();
    useUiStore.setState({ privacyMode: false });
  });

  test('shows the amount and payee, saves category, for whom and note, then moves on', async () => {
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t1', 't2']} onClose={onClose} />);
    expect(await screen.findByText('Test Cafe')).toBeTruthy();
    expect(screen.getByText('₹640')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    // Recently used first, and the three food categories are one "Food" button.
    expect(screen.getAllByText('Food')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Food' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Friends' }));
    await fireEvent.changeText(screen.getByLabelText('Note'), 'team lunch');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave).toHaveBeenCalledWith({}, 't1', {
      categoryId: 'cat_food_friends',
      forWhom: 'friends',
      note: 'team lunch',
    });
    expect(await screen.findByText('Test Cabs')).toBeTruthy();
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('every tap target is at least 44 points tall', async () => {
    await render(<QuickTagSheet ids={['t1']} onClose={jest.fn()} />);
    await screen.findByText('Test Cafe');
    for (const name of ['Travel', 'Food', 'Self', 'Family', 'Friends', 'Other']) {
      const style = screen.getByRole('button', { name }).props.style as { minHeight?: number };
      expect(style.minHeight).toBeGreaterThanOrEqual(44);
    }
  });

  test('Skip stops asking about one payment; Skip all about the rest', async () => {
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t1', 't2', 't3']} onClose={onClose} />);
    await screen.findByText('Test Cafe');
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(mockSkip).toHaveBeenCalledWith({}, ['t1']));
    expect(await screen.findByText('Test Cabs')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Skip all 2' }));
    await waitFor(() => expect(mockSkip).toHaveBeenLastCalledWith({}, ['t2', 't3']));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockSave).not.toHaveBeenCalled();
  });

  test('hides the amount in privacy mode', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<QuickTagSheet ids={['t1']} onClose={jest.fn()} />);
    await screen.findByText('Test Cafe');
    expect(screen.queryByText('₹640')).toBeNull();
    expect(screen.getByLabelText('Amount hidden')).toBeTruthy();
  });

  test('closes after the last one is saved', async () => {
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t3']} onClose={onClose} />);
    await screen.findByText('Test Shop');
    expect(screen.queryByRole('button', { name: /Skip all/ })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
});

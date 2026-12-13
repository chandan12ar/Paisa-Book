import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { AccessibilityInfo, Alert } from 'react-native';

import { getTxn } from '../../src/data/repos/transactions';
import { quickTagSuggestion } from '../../src/data/services/quick-tag';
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

  test('Save and Skip sit in a fixed footer; Later closes the sheet', async () => {
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t1', 't2']} onClose={onClose} />);
    await screen.findByText('Test Cafe');
    const footer = within(screen.getByTestId('quicktag-footer'));
    expect(footer.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(footer.getByRole('button', { name: 'Skip' })).toBeTruthy();
    const later = screen.getByRole('button', { name: 'Later' });
    expect((later.props.style as { minHeight?: number }).minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(later);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockSkip).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  test('when Skip fails it says so and stays on the payment', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockSkip.mockRejectedValueOnce(new Error('disk'));
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t1', 't2']} onClose={onClose} />);
    await screen.findByText('Test Cafe');
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith("Skip didn't save", 'It will ask again.'));
    expect(screen.getByText('Test Cafe')).toBeTruthy();
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  test('a payment that fails to load is reported and the next one opens', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    jest.mocked(getTxn).mockRejectedValueOnce(new Error('disk'));
    const onClose = jest.fn();
    await render(<QuickTagSheet ids={['t1', 't2']} onClose={onClose} />);
    expect(await screen.findByText('Test Cabs')).toBeTruthy();
    expect(alert).toHaveBeenCalledWith('Could not open this payment', expect.any(String));
    expect(onClose).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  test('picks Self when nothing is remembered for the payee', async () => {
    jest
      .mocked(quickTagSuggestion)
      .mockResolvedValueOnce({ categoryId: 'cat_travel', forWhom: null, fromMemory: false });
    await render(<QuickTagSheet ids={['t1']} onClose={jest.fn()} />);
    await screen.findByText('Test Cafe');
    const self = screen.getByRole('button', { name: 'Self' });
    expect(self.props.accessibilityState).toMatchObject({ selected: true });
    expect(self.props.accessibilityHint).toBe('Tap again to clear');
    expect(screen.queryByRole('radiogroup')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(mockSave).toHaveBeenCalledWith({}, 't1', { categoryId: 'cat_travel', forWhom: 'self', note: '' }),
    );
  });

  test('announces the next payment to VoiceOver', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    announce.mockClear();
    await render(<QuickTagSheet ids={['t1', 't2']} onClose={jest.fn()} />);
    await screen.findByText('Test Cafe');
    expect(announce).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    await screen.findByText('Test Cabs');
    await waitFor(() => expect(announce).toHaveBeenCalledWith('Payment 2 of 2, Test Cabs, 99 rupees'));
    announce.mockRestore();
  });
});

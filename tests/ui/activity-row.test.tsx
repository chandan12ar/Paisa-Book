import { fireEvent, render, screen } from '@testing-library/react-native';

import type { AccountView } from '../../src/data/repos/accounts';
import type { CategoryRow } from '../../src/data/repos/categories';
import type { TxnView } from '../../src/data/repos/transactions';
import { TxnRow } from '../../src/features/txn/TxnRow';
import { useUiStore } from '../../src/state/ui-store';

const food = {
  id: 'cat_food',
  name: 'Food',
  emoji: '🍔',
  color: '#FF9F0A',
  hidden: false,
  group: 'Food & Drink',
  isBuiltIn: true,
  sortOrder: 10,
  monthlyLimit: null,
} as unknown as CategoryRow;
const account = { id: 'acc_0042', label: 'ICICI ··0042' } as unknown as AccountView;

function txn(over: Partial<TxnView> = {}): TxnView {
  return {
    id: 't1',
    date: '2026-12-08',
    time: '15:39',
    amount: 24_950,
    direction: 'debit',
    kind: 'expense',
    accountId: 'acc_0042',
    merchantId: null,
    merchantName: 'Test Cafe',
    isPerson: null,
    categoryId: 'cat_food',
    payMethod: 'upi',
    note: null,
    merchantRaw: null,
    tags: [],
    splitGroupId: null,
    source: 'manual',
    reference: 'TEST0001',
    linkedTxnId: null,
    emiInstalmentId: null,
    confidence: 1,
    reviewStatus: 'ok',
    excludedFromSpend: false,
    forWhom: null,
    taggedAt: null,
    deletedAt: null,
    createdAt: '2026-12-08T10:00:00Z',
    ...over,
  } as TxnView;
}

beforeEach(() => useUiStore.setState({ privacyMode: false }));

describe('Activity row', () => {
  test('shows the title, the category line and the amount', async () => {
    const onPress = jest.fn();
    await render(<TxnRow txn={txn()} category={food} account={account} onPress={onPress} />);
    expect(screen.getByText('Test Cafe')).toBeTruthy();
    expect(screen.getByText('Food · ICICI ··0042 · 15:39')).toBeTruthy();
    expect(screen.getByText('₹249.50')).toBeTruthy();
    expect(screen.queryByText('Check')).toBeNull();
    await fireEvent.press(screen.getByTestId('txn-row-t1'));
    expect(onPress).toHaveBeenCalledWith('t1');
  });

  test('a credit shows a plus sign', async () => {
    await render(
      <TxnRow
        txn={txn({ direction: 'credit', kind: 'income', amount: 500_000, merchantName: 'Test Employer' })}
        category={food}
        account={account}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('+₹5,000')).toBeTruthy();
  });

  test('entries to check get a Check pill and say so to VoiceOver', async () => {
    await render(
      <TxnRow txn={txn({ reviewStatus: 'needs_review' })} category={food} account={account} onPress={jest.fn()} />,
    );
    expect(screen.getByText('Check')).toBeTruthy();
    expect(
      screen.getByLabelText(/Test Cafe, spent 249 rupees 50 paise, Food, ICICI ··0042, 15:39, UPI, needs review/),
    ).toBeTruthy();
  });

  test('not-spend pill and the for-whom icon', async () => {
    await render(
      <TxnRow
        txn={txn({ excludedFromSpend: true, forWhom: 'family' })}
        category={food}
        account={account}
        onPress={jest.fn()}
      />,
    );
    expect(screen.getByText('Not spend')).toBeTruthy();
    expect(screen.getByTestId('txn-row-for-whom')).toBeTruthy();
    expect(screen.getByLabelText(/for Family, not counted as spending$/)).toBeTruthy();
  });

  test('falls back to the note, and hides the amount in privacy mode', async () => {
    useUiStore.setState({ privacyMode: true });
    await render(<TxnRow txn={txn({ merchantName: null, note: 'Test rent share' })} onPress={jest.fn()} />);
    expect(screen.getByText('Test rent share')).toBeTruthy();
    expect(screen.getByText('Uncategorised · 15:39')).toBeTruthy();
    expect(screen.queryByText('₹249.50')).toBeNull();
    expect(screen.getByLabelText(/amount hidden/)).toBeTruthy();
  });

  test('select mode: checkbox role, checked state and long press', async () => {
    const onLongPress = jest.fn();
    const { rerender } = await render(
      <TxnRow txn={txn()} category={food} onPress={jest.fn()} onLongPress={onLongPress} selected={false} />,
    );
    const row = screen.getByTestId('txn-row-t1');
    expect(row.props.accessibilityRole).toBe('checkbox');
    expect(row.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByTestId('txn-row-unchecked')).toBeTruthy();
    await fireEvent(row, 'longPress');
    expect(onLongPress).toHaveBeenCalledWith('t1');
    await rerender(<TxnRow txn={txn()} category={food} onPress={jest.fn()} selected />);
    expect(screen.getByTestId('txn-row-checked')).toBeTruthy();
  });
});

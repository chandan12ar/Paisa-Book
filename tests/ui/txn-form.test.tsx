import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { TxnForm } from '../../src/features/txn/TxnForm';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('../../src/hooks/useAccounts', () => ({
  useAccounts: () => ({ list: [], byId: new Map(), reload: jest.fn() }),
}));
const cat = {
  id: 'cat_food_self',
  name: 'Food',
  emoji: '🍽️',
  color: '#E8590C',
  hidden: false,
  group: 'Daily',
  isBuiltIn: true,
  sortOrder: 10,
  monthlyLimit: null,
};
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({ list: [cat], byId: new Map([[cat.id, cat]]) }),
}));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn() }));
const mockSave = jest.fn(async () => 'txn_1');
jest.mock('../../src/data/services/txn-actions', () => ({
  saveTxnForm: (...a: unknown[]) => mockSave(...(a as [])),
  deleteTxn: jest.fn(),
}));
jest.mock('../../src/data/services/emi', () => ({ matchTxnToEmi: jest.fn(async () => 'none') }));
jest.mock('../../src/data/repos/transactions', () => ({ restoreTxn: jest.fn() }));

describe('Add expense flow', () => {
  beforeEach(() => mockSave.mockClear());

  test('asks for an amount and a category before saving', async () => {
    await render(<TxnForm />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Pick a category')).toBeTruthy();
    expect(mockSave).not.toHaveBeenCalled();
  });

  test('saves ₹250 on Food in paise', async () => {
    await render(<TxnForm />);
    await fireEvent.changeText(screen.getByLabelText('Amount in rupees'), '250');
    await fireEvent.press(screen.getByText('Food'));
    await fireEvent.changeText(screen.getByLabelText('Paid to'), 'Chai Point');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockSave).toHaveBeenCalled());
    expect(mockSave).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({
        amount: 25000,
        categoryId: 'cat_food_self',
        merchantName: 'Chai Point',
        direction: 'debit',
      }),
      undefined,
    );
  });

  test('saves who it was for, and a second tap clears it', async () => {
    await render(<TxnForm />);
    await fireEvent.changeText(screen.getByLabelText('Amount in rupees'), '400');
    await fireEvent.press(screen.getByText('Food'));
    await fireEvent.press(screen.getByRole('button', { name: 'Friends' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Family' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
    expect(mockSave).toHaveBeenLastCalledWith(undefined, expect.objectContaining({ forWhom: 'family' }), undefined);
  });
});

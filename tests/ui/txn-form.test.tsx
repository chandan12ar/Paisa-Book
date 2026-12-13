import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { countsAsSpend, getTxn, insertTxn, type TxnView } from '../../src/data/repos/transactions';
import { draftChanged, initialDraft, switchDirection, TxnForm } from '../../src/features/txn/TxnForm';
import { makeTestCtx } from '../core/data/testdb';

const mockBack = jest.fn();
let mockPrevent: { on: boolean; cb?: (o: { data: { action: unknown }; repeat: () => void }) => void } = { on: false };
const mockDisable = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: (...a: unknown[]) => mockBack(...a), push: jest.fn() },
  usePreventRemove: (on: boolean, cb: typeof mockPrevent.cb) => {
    mockPrevent = { on, cb };
    return mockDisable;
  },
}));
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);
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
const mockIncome = { ...cat, id: 'cat_income', name: 'Income', color: '#30D158', group: 'Money', sortOrder: 90 };
jest.mock('../../src/hooks/useCategories', () => ({
  useCategories: () => ({
    list: [cat, mockIncome],
    byId: new Map([
      [cat.id, cat],
      [mockIncome.id, mockIncome],
    ]),
  }),
}));
const mockCtx = { current: undefined as unknown };
jest.mock('../../src/data/app-ctx', () => ({ appCtx: () => mockCtx.current }));
const mockSave = jest.fn(async (..._a: unknown[]) => 'txn_1');
const mockDelete = jest.fn(async (..._a: unknown[]) => undefined);
jest.mock('../../src/data/services/txn-actions', () => ({
  saveTxnForm: (...a: unknown[]) => mockSave(...a),
  deleteTxn: (...a: unknown[]) => mockDelete(...a),
}));
jest.mock('../../src/data/services/emi', () => ({ matchTxnToEmi: jest.fn(async () => 'none') }));
jest.mock('../../src/data/repos/transactions', () => ({
  ...jest.requireActual('../../src/data/repos/transactions'),
  restoreTxn: jest.fn(),
}));

/** A ₹10 debit captured from a bank SMS, as the owner had it. */
function capturedDebit(over: Partial<TxnView> = {}): TxnView {
  return {
    id: 't1',
    date: '2026-12-03',
    time: '10:00',
    amount: 1000,
    direction: 'debit',
    kind: 'expense',
    accountId: null,
    merchantId: null,
    merchantName: 'TEST SHOP',
    isPerson: null,
    categoryId: 'cat_food_self',
    payMethod: 'upi',
    note: null,
    merchantRaw: 'TEST SHOP',
    tags: [],
    splitGroupId: null,
    source: 'sms',
    reference: 'TEST0001',
    linkedTxnId: null,
    emiInstalmentId: null,
    confidence: 80,
    reviewStatus: 'needs_review',
    excludedFromSpend: false,
    forWhom: null,
    taggedAt: null,
    deletedAt: null,
    createdAt: '2026-12-03T04:30:00.000Z',
    ...over,
  } as TxnView;
}

beforeEach(() => {
  mockSave.mockReset();
  mockSave.mockImplementation(async () => 'txn_1');
  mockDelete.mockClear();
  mockBack.mockClear();
  mockDisable.mockClear();
  mockCtx.current = undefined;
});

describe('Add expense flow', () => {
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

describe('Editing a captured entry: Spent → Received (owner bug report)', () => {
  test('Received can be selected, is saved as a credit, and the stored row stops counting as spend', async () => {
    const ctx = await makeTestCtx();
    mockCtx.current = ctx;
    const id = await insertTxn(ctx, {
      date: '2026-12-03',
      time: '10:00',
      amount: 1000,
      direction: 'debit',
      kind: 'expense',
      source: 'sms',
      categoryId: 'cat_food_self',
      payMethod: 'upi',
      reference: 'TEST0001',
      reviewStatus: 'needs_review',
      confidence: 70,
    } as Parameters<typeof insertTxn>[1]);
    const stored = (await getTxn(ctx, id))!;
    expect(countsAsSpend(stored)).toBe(true);
    const actual = jest.requireActual<typeof import('../../src/data/services/txn-actions')>(
      '../../src/data/services/txn-actions',
    );
    mockSave.mockImplementation((c, v, i) => actual.saveTxnForm(c as never, v as never, i as string));

    await render(<TxnForm txn={stored} />);
    expect(screen.getByRole('radio', { name: 'Spent' }).props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(screen.getByRole('radio', { name: 'Received' }));
    expect(screen.getByRole('radio', { name: 'Received' }).props.accessibilityState).toEqual({ checked: true });
    expect(screen.getByRole('radio', { name: 'Spent' }).props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByText('Saved as money received: it will no longer count as spending.')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockSave).toHaveBeenCalledWith(
      ctx,
      expect.objectContaining({ direction: 'credit', kind: 'income', categoryId: 'cat_income', amount: 1000 }),
      id,
    );
    const after = (await getTxn(ctx, id))!;
    expect(after.direction).toBe('credit');
    expect(after.kind).toBe('income');
    expect(after.reviewStatus).toBe('confirmed');
    expect(countsAsSpend(after)).toBe(false);
    // Leaving after a save must not ask about unsaved changes.
    expect(mockDisable).toHaveBeenCalled();
  });

  test('Save changes is disabled until something changes', async () => {
    await render(<TxnForm txn={capturedDebit()} />);
    const btn = screen.getByRole('button', { name: 'Save changes' });
    expect(btn.props.accessibilityState).toEqual(expect.objectContaining({ disabled: true }));
    expect(screen.getByText('No changes yet')).toBeTruthy();
    expect(mockPrevent.on).toBe(false);
    await fireEvent.press(screen.getByRole('radio', { name: 'Received' }));
    expect(screen.getByRole('button', { name: 'Save changes' }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false }),
    );
    expect(screen.getByText('You have unsaved changes')).toBeTruthy();
    // Back to Spent: nothing left to save again.
    await fireEvent.press(screen.getByRole('radio', { name: 'Spent' }));
    expect(screen.getByRole('button', { name: 'Save changes' }).props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true }),
    );
  });

  test('leaving with unsaved changes asks Discard changes? with Keep editing / Discard', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<TxnForm txn={capturedDebit()} />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Received' }));
    expect(mockPrevent.on).toBe(true);
    const repeat = jest.fn();
    mockPrevent.cb!({ data: { action: { type: 'GO_BACK' } }, repeat });
    expect(alert).toHaveBeenCalledWith('Discard changes?', expect.any(String), expect.any(Array));
    const buttons = alert.mock.calls[0]![2]!;
    expect(buttons.map((b) => b.text)).toEqual(['Keep editing', 'Discard']);
    buttons[0]!.onPress?.();
    expect(repeat).not.toHaveBeenCalled();
    await act(async () => buttons[1]!.onPress?.());
    expect(repeat).toHaveBeenCalled();
    alert.mockRestore();
  });

  test('Delete asks first, then deletes with an undo toast', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<TxnForm txn={capturedDebit({ reviewStatus: 'confirmed' })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(alert).toHaveBeenCalledWith('Delete this entry?', expect.any(String), expect.any(Array));
    expect(mockDelete).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => buttons.find((b) => b.text === 'Delete')!.onPress?.());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockDelete).toHaveBeenCalledWith(undefined, 't1');
    alert.mockRestore();
  });
});

describe('switchDirection', () => {
  const debit = initialDraft(capturedDebit());

  test('pressing the side already selected changes nothing (an EMI stays an EMI)', () => {
    const emi = { ...debit, kind: 'emi' as const };
    expect(switchDirection(emi, 'debit')).toBe(emi);
  });

  test('Received makes it income in the Income category and clears "for whom"', () => {
    const r = switchDirection({ ...debit, forWhom: 'self' }, 'credit');
    expect(r).toEqual(expect.objectContaining({ direction: 'credit', kind: 'income', categoryId: 'cat_income' }));
    expect(r.forWhom).toBeNull();
  });

  test('a transfer stays a transfer on either side', () => {
    const tr = { ...debit, kind: 'transfer' as const };
    expect(switchDirection(tr, 'credit').kind).toBe('transfer');
    expect(switchDirection({ ...tr, direction: 'credit' }, 'debit').kind).toBe('transfer');
  });

  test('switching back restores how the saved entry was stored', () => {
    const original = capturedDebit({ kind: 'emi', forWhom: 'family' });
    const start = initialDraft(original);
    const back = switchDirection(switchDirection(start, 'credit', original), 'debit', original);
    expect(draftChanged(back, start)).toBe(false);
  });

  test('a new entry switched back to Spent drops the Income category', () => {
    const r = switchDirection(switchDirection(initialDraft(), 'credit'), 'debit');
    expect(r).toEqual(expect.objectContaining({ direction: 'debit', kind: 'expense', categoryId: null }));
  });
});

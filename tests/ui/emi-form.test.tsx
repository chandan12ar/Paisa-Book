import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import EditEmi from '../../src/app/emi/edit';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock('../../src/hooks/useAccounts', () => ({
  useAccounts: () => ({ list: [], byId: new Map(), reload: jest.fn() }),
}));
jest.mock('../../src/data/app-ctx', () => ({ appCtx: jest.fn() }));
const mockCreate = jest.fn();
jest.mock('../../src/data/repos/obligations', () => ({
  createObligation: (...a: unknown[]) => mockCreate(...a),
  updateObligation: jest.fn(),
  deleteObligation: jest.fn(),
  getObligation: jest.fn(),
}));
jest.mock('../../src/data/repos/transactions', () => ({ listTxns: jest.fn(async () => []), updateTxn: jest.fn() }));
jest.mock('../../src/data/services/emi', () => ({ matchTxnToEmi: jest.fn(), refreshSchedules: jest.fn() }));
jest.mock('../../src/data/tx', () => ({ withTransaction: (_c: unknown, fn: () => Promise<unknown>) => fn() }));

describe('Add EMI form', () => {
  test('shows field errors and saves nothing when empty', async () => {
    await render(<EditEmi />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Give it a name, like "Bike loan".')).toBeTruthy();
    expect(screen.getByText('Enter the monthly amount.')).toBeTruthy();
    expect(screen.getByText('Pick a day from 1 to 31.')).toBeTruthy();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  test('saves a complete EMI', async () => {
    await render(<EditEmi />);
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Bike loan');
    await fireEvent.changeText(screen.getByLabelText('Amount each month (₹)'), '2340');
    await fireEvent.changeText(screen.getByLabelText('Due day'), '5');
    await fireEvent.changeText(screen.getByLabelText('Total EMIs'), '24');
    await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(mockCreate).toHaveBeenCalled());
    expect(mockCreate).toHaveBeenCalledWith(
      undefined,
      expect.objectContaining({ name: 'Bike loan', amount: 234000, dueDay: 5, totalInstalments: 24 }),
    );
  });
});

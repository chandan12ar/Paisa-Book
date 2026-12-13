import { bankNote, lenderNote } from '../../../src/core/emi/dispute';

it('dispute notes carry both debits and the excess', () => {
  const input = {
    obligationName: 'Snapmint',
    lender: 'Snapmint Financial',
    dueDate: '2026-12-03',
    expected: 149900,
    accountLabel: 'Union ••0002',
    debits: [
      { date: '2026-12-03', time: '12:37', amount: 149900, reference: 'TEST0002', channel: 'UPI' },
      { date: '2026-12-03', time: '15:18', amount: 149900, reference: 'TEST0001', channel: 'AutoPay' },
    ],
  };
  const l = lenderNote(input);
  expect(l).toContain('12:37');
  expect(l).toContain('15:18');
  expect(l).toMatch(/refund the excess ₹1,499/);
  expect(bankNote(input)).toContain('raise a dispute');
});

import { validateTxnForm, type TxnFormDraft } from '../../src/features/txn/form-model';

const base: TxnFormDraft = {
  direction: 'debit',
  kind: 'expense',
  amountText: '1,499.50',
  merchantName: ' Snapmint ',
  categoryId: 'cat_emi',
  accountId: null,
  date: '2026-12-06',
  time: '',
  payMethod: 'upi',
  note: '',
  tagsText: '#emi, phone',
};

describe('add/edit form validation', () => {
  it('accepts a good form and turns it into paise and tags', () => {
    const { values, errors } = validateTxnForm(base);
    expect(errors).toEqual({});
    expect(values).toMatchObject({ amount: 149950, merchantName: 'Snapmint', tags: ['emi', 'phone'], time: null });
  });
  it('rejects empty amount, bad date, bad time and a missing category', () => {
    const { values, errors } = validateTxnForm({
      ...base,
      amountText: '',
      date: '2026-13-40',
      time: '25:00',
      categoryId: null,
    });
    expect(values).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['amount', 'category', 'date', 'time']);
  });
  it('does not need a category for money received', () => {
    expect(validateTxnForm({ ...base, direction: 'credit', kind: 'income', categoryId: null }).values).not.toBeNull();
  });
});

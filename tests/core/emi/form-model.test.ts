import { draftFromObligation, emptyEmiDraft, validateEmiDraft } from '../../../src/features/emi/form-model';

describe('Add EMI form validation', () => {
  it('requires name, amount, due day and EMI count', () => {
    const { values, errors } = validateEmiDraft(emptyEmiDraft('2026-12-13'));
    expect(values).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(['amount', 'count', 'dueDay', 'name']);
  });
  it('builds a valid obligation with default keywords and rate in hundredths', () => {
    const d = {
      ...emptyEmiDraft('2026-12-13'),
      name: 'Bike loan',
      lender: 'Bajaj Finance Ltd',
      amount: '2,340',
      dueDay: '5',
      count: '24',
      principal: '50000',
      rate: '12.5',
    };
    const { values } = validateEmiDraft(d);
    expect(values).toMatchObject({
      amount: 234000,
      dueDay: 5,
      totalInstalments: 24,
      principal: 5000000,
      ratePct: 1250,
      startDate: '2026-12-01',
      matchKeywords: ['bajaj', 'finance', 'bike'],
      remindDays: [3, 1, 0],
    });
    expect(draftFromObligation(values!)).toMatchObject({ amount: '2340', rate: '12.5', count: '24' });
  });
  it('end month mode stores the month end; card bills need no amount', () => {
    const { values } = validateEmiDraft({
      ...emptyEmiDraft('2026-12-13'),
      type: 'credit_card',
      name: 'ICICI card',
      dueDay: '18',
      lengthMode: 'end',
      endMonth: '2027-02',
    });
    expect(values).toMatchObject({ amount: null, endDate: '2027-02-28', totalInstalments: null });
  });
  it('rejects an end before the start and silly rates', () => {
    const { errors } = validateEmiDraft({
      ...emptyEmiDraft('2026-12-13'),
      name: 'x',
      amount: '10',
      dueDay: '1',
      lengthMode: 'end',
      endMonth: '2026-01',
      rate: '99',
    });
    expect(errors.endMonth).toBeDefined();
    expect(errors.rate).toBeDefined();
  });
});

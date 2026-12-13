import { historyDetail, historyTitle } from '../../../src/features/activity/historyLabels';

const base = { kind: 'expense', merchantName: 'Test Shop', note: null, payMethod: 'upi', source: 'sms' } as const;

describe('History row labels', () => {
  test('title is the category, else the payee, else the kind, else Uncategorised', () => {
    expect(historyTitle(base, { name: 'Food' })).toBe('Food');
    expect(historyTitle(base, null)).toBe('Test Shop');
    expect(historyTitle({ ...base, kind: 'transfer', merchantName: null }, null)).toBe('Transfer');
    expect(historyTitle({ ...base, merchantName: null }, null)).toBe('Uncategorised');
  });

  test('detail shows note or payee, pay method and source, without repeating the title', () => {
    expect(historyDetail(base, { name: 'Food' })).toBe('Test Shop · UPI · SMS');
    expect(historyDetail({ ...base, note: 'Test lunch' }, { name: 'Food' })).toBe('Test lunch · UPI · SMS');
    expect(historyDetail(base, null)).toBe('UPI · SMS');
    expect(historyDetail({ ...base, payMethod: 'other', source: 'manual' }, null)).toBe('Manual');
  });
});

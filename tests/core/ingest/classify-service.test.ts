import { analyse } from '../../../src/core/ingest/analyse';

const AT = '2026-12-06T10:00:00+05:30';

/** Service and card-admin texts carry amounts but are not money moving; they must never become transactions. */
describe('service messages are not transactions', () => {
  test.each([
    'International usage has been enabled on your Debit Card XX0034. Daily limit Rs 50,000.',
    'Your card can be used for online txns up to Rs 1,00,000 per day.',
    'Your Debit Card XX0034 limit has been changed to Rs 25,000 per day.',
    'Dear Customer, your new Debit Card XX0034 has been dispatched. Annual fee Rs 236 will be charged.',
    'Refund of Rs.349 initiated for your order. It will be credited in 5-7 working days.',
  ])('%s', (text) => {
    const a = analyse(text, AT, null);
    expect(['debit', 'credit', 'refund']).not.toContain(a.cls);
    expect(a.parsed).toBeNull();
  });
});

describe('card spends worded without a debit verb still count', () => {
  test('debit card "has been used for"', () => {
    const a = analyse('Your Debit Card XX0034 has been used for Rs.120.00 at CHAI POINT on 06-12-2026.', AT, null);
    expect(a.cls).toBe('debit');
    expect(a.parsed?.amountPaise).toBe(12000);
    expect(a.parsed?.merchantRaw).toBe('CHAI POINT');
  });
  test('a weak spend word never beats a credit word', () => {
    expect(analyse('Transaction of Rs 500.00 credited to your A/c XX0012 on 05-12-2026.', AT, null).cls).toBe('credit');
  });
});

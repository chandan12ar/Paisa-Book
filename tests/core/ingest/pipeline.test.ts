import {
  findMerge,
  findPossibleDuplicate,
  findRefundOriginal,
  findTransferPair,
  type LedgerRow,
} from '../../../src/core/ingest/match';
import { guessIsPerson, merchantDisplay, merchantKey, payMethodFor } from '../../../src/core/ingest/normalise';
import { runPipeline, splitMessages, type AccountRef, type PipelineContext } from '../../../src/core/ingest/pipeline';
import { classify } from '../../../src/core/ingest/classify';

const AT = '2026-12-06T10:00:00+05:30';
const accounts: AccountRef[] = [
  { id: 'acc_union', last4: '0012', bank: 'unionbank', type: 'savings' },
  { id: 'acc_icici', last4: '0034', bank: 'icici', type: 'savings' },
  { id: 'acc_card', last4: '0045', bank: 'icici', type: 'credit_card' },
];
const row = (o: Partial<LedgerRow> & { id: string }): LedgerRow => ({
  date: '2026-12-05',
  time: '10:21',
  amount: 25000,
  direction: 'debit',
  kind: 'expense',
  accountId: 'acc_union',
  merchantKey: 'swiggy',
  reference: null,
  linkedTxnId: null,
  ...o,
});
function ctx(recent: LedgerRow[] = [], seen: string[] = []): PipelineContext {
  return { accounts, recent, hashSeen: (h) => seen.includes(h) };
}

describe('classify', () => {
  test.each([
    ['otp', '839201 is your OTP for login'],
    ['otp', 'Your one time password is 4412'],
    ['otp', 'Verification code 99881 for your request'],
    ['promo', 'Limited period offer on personal loans, apply now'],
    ['promo', 'You can win a car! Apply now'],
    ['promo', 'Pre-approved credit card waiting for you'],
    ['reminder', 'Your EMI of Rs 1,499 is due on 05-12-2026'],
    ['reminder', 'Rs 999 will be debited on 10-12-2026 for your SIP'],
    ['reminder', 'Your statement is generated. Minimum amount due Rs 500'],
    ['failed', 'Your payment of Rs 200 failed'],
    ['failed', 'Txn of Rs 50 declined'],
    ['failed', 'Rs 50 reversed due to technical error'],
    ['refund', 'Refund of Rs 99 credited to your A/c XX0012'],
    ['refund', 'Rs 99 credited as reversal of txn TEST1234'],
    ['refund', 'Cashback of Rs 10 credited to your wallet'],
    ['debit', 'Rs 100 debited from A/c XX0012'],
    ['debit', 'Spent Rs 100 on card 0045'],
    ['debit', 'Paid ₹20 to Ramu'],
    ['credit', 'Rs 100 credited to A/c XX0012'],
    ['credit', 'Received ₹20 from Ramu'],
    ['credit', 'INR 500 deposited in your account'],
    ['unrecognised', 'Your card has been dispatched'],
    ['unrecognised', 'Welcome to net banking'],
    ['unrecognised', 'Debited from A/c XX0012 today'],
  ])('%s: %s', (cls, text) => {
    expect(classify(text)).toBe(cls);
  });

  test('a safety tail does not make a real debit an OTP', () => {
    expect(classify('Rs 120 debited from A/c XX0012 to swiggy@icici. Never share your OTP, PIN or CVV.')).toBe('debit');
  });
});

describe('normalise', () => {
  test('merchant key prefers the VPA and strips noise', () => {
    expect(merchantKey('SWIGGY', 'Swiggy@ICICI')).toBe('swiggy@icici');
    expect(merchantKey('NACH-BAJAJ FINANCE LTD', null)).toBe('bajaj finance');
    expect(merchantKey('A', null)).toBeNull();
  });
  test('display names', () => {
    expect(merchantDisplay(null, 'swiggy.stores@axl')).toBe('Swiggy Stores');
    expect(merchantDisplay('BAJAJ FINANCE LTD', null)).toBe('Bajaj Finance Ltd');
    expect(merchantDisplay('Ramu Tea Stall', null)).toBe('Ramu Tea Stall');
    expect(merchantDisplay('swiggy@icici', 'swiggy@icici')).toBe('Swiggy');
  });
  test('person vs shop guesses', () => {
    expect(guessIsPerson('RAVI KUMAR', null)).toBe(true);
    expect(guessIsPerson(null, 'ravi.kumar@okaxis')).toBe(true);
    expect(guessIsPerson('ACME TECH PVT LTD', null)).toBe(false);
    expect(guessIsPerson(null, 'paytmqr12345678@paytm')).toBe(false);
    expect(guessIsPerson('SWIGGY', 'swiggy@icici')).toBe(false);
    expect(guessIsPerson(null, null)).toBeNull();
  });
  test('pay method from channel', () => {
    expect(payMethodFor('upi_autopay', null)).toBe('nach');
    expect(payMethodFor('imps', null)).toBe('netbanking');
    expect(payMethodFor(null, '0045')).toBe('card');
    expect(payMethodFor(null, null)).toBe('other');
  });
});

describe('matching', () => {
  test('merge: same reference, or same amount/account within 3 minutes', () => {
    const recent = [row({ id: 'a', reference: 'TEST1111' })];
    expect(findMerge({ ...recent[0]!, reference: 'TEST1111', time: '18:00' }, recent)?.id).toBe('a');
    expect(findMerge({ ...recent[0]!, reference: null, time: '10:23' }, recent)?.id).toBe('a');
    expect(findMerge({ ...recent[0]!, reference: null, time: '10:30' }, recent)).toBeNull();
    expect(findMerge({ ...recent[0]!, reference: null, accountId: 'acc_icici', time: '10:22' }, recent)).toBeNull();
    expect(findMerge({ ...recent[0]!, reference: null, accountId: null, time: '10:22' }, recent)?.id).toBe('a');
  });
  test('self-transfer pairing', () => {
    const recent = [row({ id: 'out', amount: 500000, accountId: 'acc_union', time: '09:00' })];
    const own = new Set(['acc_union', 'acc_icici']);
    const c = {
      date: '2026-12-05',
      time: '09:20',
      amount: 500000,
      direction: 'credit' as const,
      accountId: 'acc_icici',
      merchantKey: null,
      reference: null,
    };
    expect(findTransferPair(c, recent, own)?.id).toBe('out');
    expect(findTransferPair({ ...c, time: '10:00' }, recent, own)).toBeNull();
    expect(findTransferPair({ ...c, accountId: 'acc_union' }, recent, own)).toBeNull();
    expect(findTransferPair({ ...c, accountId: null }, recent, own)).toBeNull();
  });
  test('refund finds the original within 45 days, exact amount first', () => {
    const recent = [
      row({ id: 'big', amount: 99900, merchantKey: 'amazon', date: '2026-11-20' }),
      row({ id: 'exact', amount: 34900, merchantKey: 'amazon', date: '2026-11-10' }),
      row({ id: 'old', amount: 34900, merchantKey: 'amazon', date: '2026-09-01' }),
    ];
    const c = {
      date: '2026-12-02',
      time: null,
      amount: 34900,
      direction: 'credit' as const,
      accountId: 'acc_union',
      merchantKey: 'amazon',
      reference: null,
    };
    expect(findRefundOriginal(c, recent)?.id).toBe('exact');
    expect(findRefundOriginal({ ...c, amount: 50000 }, recent)?.id).toBe('big');
    expect(findRefundOriginal({ ...c, merchantKey: 'flipkart' }, recent)).toBeNull();
  });
  test('possible duplicate charge: same merchant and amount within 10 minutes, different refs', () => {
    const recent = [row({ id: 'first', reference: 'TEST0001', time: '12:37' })];
    const c = {
      date: '2026-12-05',
      time: '12:44',
      amount: 25000,
      direction: 'debit' as const,
      accountId: 'acc_union',
      merchantKey: 'swiggy',
      reference: 'TEST0002',
    };
    expect(findPossibleDuplicate(c, recent)?.id).toBe('first');
    expect(findPossibleDuplicate({ ...c, time: '13:00' }, recent)).toBeNull();
  });
});

describe('runPipeline', () => {
  test('a Union Bank debit becomes an expense on the known account with balance', () => {
    const r = runPipeline(
      {
        text: 'A/c *0012 Debited for Rs:250.00 on 05-12-2026 10:21:33 by Mob Bk ref no TEST123456 Avl Bal Rs:12,345.67 -Union Bank of India',
        receivedAt: AT,
        source: 'sms',
      },
      ctx(),
    );
    expect(r.status).toBe('transaction');
    if (r.status !== 'transaction') return;
    expect(r.account).toEqual({ kind: 'existing', id: 'acc_union' });
    expect(r.draft).toMatchObject({
      amount: 25000,
      direction: 'debit',
      kind: 'expense',
      payMethod: 'netbanking',
      date: '2026-12-05',
      time: '10:21',
    });
    expect(r.balance).toEqual({ paise: 1234567, at: AT });
  });

  test('the same text again is a duplicate; OTPs are dropped', () => {
    const text = 'Rs 100 debited from A/c XX0012 to swiggy@icici on 05-12-2026';
    const first = runPipeline({ text, receivedAt: AT, source: 'paste' }, ctx());
    expect(
      runPipeline({ text: `  ${text.toUpperCase()} `, receivedAt: AT, source: 'paste' }, ctx([], [first.rawHash]))
        .status,
    ).toBe('duplicate');
    expect(
      runPipeline({ text: '123456 is your OTP for Rs 500 payment', receivedAt: AT, source: 'sms' }, ctx()).status,
    ).toBe('otp');
  });

  test('unknown account last4 on a debit asks for a new pending account', () => {
    const r = runPipeline(
      { text: 'Rs 100 debited from A/c XX0077 to dmart@ybl on 05-12-2026', receivedAt: AT, source: 'sms' },
      ctx(),
    );
    expect(r.status === 'transaction' && r.account).toEqual({
      kind: 'pending',
      last4: '0077',
      bank: 'other',
      type: 'savings',
    });
  });

  test('bank SMS + PhonePe notification for the same payment merge', () => {
    const recent = [row({ id: 'sms1', time: '10:00', date: '2026-12-06', amount: 25000 })];
    const r = runPipeline(
      {
        text: 'Paid ₹250 to Swiggy',
        sender: 'PHONEPE',
        receivedAt: '2026-12-06T10:01:00+05:30',
        source: 'notification',
      },
      ctx(recent),
    );
    expect(r.status === 'transaction' && r.mergeWithId).toBe('sms1');
  });

  test('refund links to the original order', () => {
    const recent = [row({ id: 'order', amount: 34900, merchantKey: 'amazon', date: '2026-11-28' })];
    const r = runPipeline(
      {
        text: 'Refund of Rs.349.00 from AMAZON credited to your A/c XX0012 on 02-12-2026',
        receivedAt: AT,
        source: 'sms',
      },
      ctx(recent),
    );
    expect(r.status === 'transaction' && r.draft.kind).toBe('refund');
    expect(r.status === 'transaction' && r.refundOfId).toBe('order');
  });

  test('credit card bill payment is not spending; transfer between own accounts is linked', () => {
    const card = runPipeline(
      {
        text: 'Rs 12,450.00 debited from A/c XX0012 on 05-12-2026 towards Credit Card bill payment via BillDesk',
        receivedAt: AT,
        source: 'sms',
      },
      ctx(),
    );
    expect(card.status === 'transaction' && card.draft.kind).toBe('card_payment');
    const recent = [row({ id: 'out', amount: 1000000, time: '09:00', date: '2026-12-06', merchantKey: null })];
    const t = runPipeline(
      {
        text: 'ICICI Bank Acct XX034 is credited with Rs 10,000.00 on 06-Dec-26 09:10 from TEST PERSON',
        receivedAt: AT,
        source: 'sms',
      },
      ctx(recent),
    );
    expect(t.status === 'transaction' && t.draft.kind).toBe('transfer');
    expect(t.status === 'transaction' && t.transferWithId).toBe('out');
  });

  test('salary-like credits are flagged', () => {
    const r = runPipeline(
      {
        text: 'Your salary of Rs.65,000.00 has been credited to A/c XX0012 on 01-12-2026 by NEFT from ACME TECH PVT LTD.',
        receivedAt: AT,
        source: 'sms',
      },
      ctx(),
    );
    expect(r.status === 'transaction' && r.salaryLike).toBe(true);
  });

  test('balance-only and reminders', () => {
    const b = runPipeline(
      { text: 'Avl Bal in A/c XX0012 is Rs 5,432.10 as of 06-12-2026', receivedAt: AT, source: 'sms' },
      ctx(),
    );
    expect(b).toMatchObject({
      status: 'balance',
      account: { kind: 'existing', id: 'acc_union' },
      balancePaise: 543210,
    });
    expect(
      runPipeline({ text: 'Your EMI of Rs 1,499 is due on 05-12-2026', receivedAt: AT, source: 'sms' }, ctx()).status,
    ).toBe('reminder');
  });
});

test('splitMessages splits on blank lines and ---', () => {
  expect(
    splitMessages(
      'Rs 10 debited from A/c XX0012\n\nRs 20 credited to A/c XX0012\n---\nINR 5.00 debited\nA/c no. XX0012',
    ),
  ).toHaveLength(3);
});

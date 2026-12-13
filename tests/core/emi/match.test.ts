import { defaultKeywords, matchDebit, possibleDuplicates, scoreMatch } from '../../../src/core/emi/match';
import { debit, inst, obl } from './fixtures';

describe('EMI matching score table', () => {
  it('exact amount + keyword + mandate + account = 110', () => {
    expect(scoreMatch(debit(), obl(), inst())).toBe(110);
  });
  it('±1% amount gives 35', () => {
    expect(scoreMatch(debit({ amount: 150500, text: '', payMethod: 'upi', accountId: null }), obl(), inst())).toBe(35);
  });
  it('amount too far or outside the window is no match', () => {
    expect(scoreMatch(debit({ amount: 160000 }), obl(), inst())).toBeNull();
    expect(scoreMatch(debit({ date: '2026-11-27' }), obl(), inst())).toBeNull();
    expect(scoreMatch(debit({ date: '2026-12-10' }), obl(), inst())).toBe(110);
    expect(scoreMatch(debit({ date: '2026-12-11' }), obl(), inst())).toBeNull();
  });
  it('manual UPI with only amount + keyword reaches the threshold (80)', () => {
    expect(scoreMatch(debit({ payMethod: 'upi', accountId: 'acc_other' }), obl(), inst())).toBe(80);
  });
  it('amount alone (50) is not enough', () => {
    expect(
      matchDebit(debit({ text: 'someone', payMethod: 'upi', accountId: null }), [
        { obligation: obl(), instalment: inst() },
      ]),
    ).toEqual({ kind: 'none' });
  });
  it('default keywords drop filler words', () => {
    expect(defaultKeywords('Bike loan', 'Bajaj Finance Ltd')).toEqual(['bajaj', 'finance', 'bike']);
  });
});

describe('Double debit (the Dec-2026 scenario)', () => {
  it('manual UPI payment then NACH the same day → second is double', () => {
    const o = obl();
    const i = inst();
    const upi = debit({
      id: 'upi',
      time: '12:37',
      payMethod: 'upi',
      text: 'Paid to Snapmint via PhonePe',
      reference: 'TEST0002',
    });
    const first = matchDebit(upi, [{ obligation: o, instalment: i }]);
    expect(first.kind).toBe('paid');
    const paid = { ...i, status: 'paid' as const, paidTxnIds: ['upi'] };
    const nach = debit({ id: 'nach' });
    const second = matchDebit(nach, [{ obligation: o, instalment: paid }]);
    expect(second.kind).toBe('double');
  });
  it('the same txn is never matched twice', () => {
    const paid = inst({ status: 'paid', paidTxnIds: ['t1'] });
    expect(matchDebit(debit(), [{ obligation: obl(), instalment: paid }]).kind).toBe('none');
  });
  it('two different obligations scoring the same is ambiguous', () => {
    const a = {
      obligation: obl({ id: 'a', name: 'Alpha', lender: null, matchKeywords: ['snapmint'] }),
      instalment: inst({ id: 'ia', obligationId: 'a' }),
    };
    const b = {
      obligation: obl({ id: 'b', name: 'Beta', lender: null, matchKeywords: ['snapmint'] }),
      instalment: inst({ id: 'ib', obligationId: 'b' }),
    };
    expect(matchDebit(debit(), [a, b]).kind).toBe('ambiguous');
  });
  it('prefers the earliest open month of the same obligation', () => {
    const nov = { obligation: obl(), instalment: inst({ id: 'nov', dueDate: '2026-11-30', status: 'missed' }) };
    const dec = { obligation: obl(), instalment: inst({ id: 'dec', dueDate: '2026-12-03' }) };
    const r = matchDebit(debit({ date: '2026-12-02' }), [dec, nov]);
    expect(r.kind === 'paid' && r.candidate.instalment.id).toBe('nov');
  });
});

describe('generic duplicate guard', () => {
  it('flags same merchant + amount within 10 minutes with different references', () => {
    const a = { ...debit({ id: 'a', time: '10:00', payMethod: 'upi', reference: 'TEST1' }), merchantKey: 'zomato' };
    const b = { ...debit({ id: 'b', time: '10:07', payMethod: 'upi', reference: 'TEST2' }), merchantKey: 'zomato' };
    const c = { ...debit({ id: 'c', time: '10:30', payMethod: 'upi', reference: 'TEST3' }), merchantKey: 'zomato' };
    expect(possibleDuplicates([a, b, c])).toEqual([['a', 'b']]);
  });
});

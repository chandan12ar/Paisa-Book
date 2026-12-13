import { matchesQuery, parseQuery } from '../../../src/core/search/query';

const now = new Date('2026-12-13T10:00:00+05:30');

describe('search query', () => {
  it('reads amounts, tags, accounts and free text', () => {
    const q = parseQuery('swiggy >200 <1,500 #work @icici', now);
    expect(q).toMatchObject({
      text: ['swiggy'],
      minPaise: 200_00,
      maxPaise: 1500_00,
      tags: ['work'],
      accounts: ['icici'],
    });
    expect(parseQuery('>2k', now).minPaise).toBe(2000_00);
  });

  it('reads relative and named dates in IST', () => {
    expect(parseQuery('last month', now)).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(parseQuery('this month', now)).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });
    expect(parseQuery('yesterday', now)).toMatchObject({ from: '2026-12-12', to: '2026-12-12' });
    expect(parseQuery('feb', now)).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
    expect(parseQuery('dec 2025', now)).toMatchObject({ from: '2025-12-01', to: '2025-12-31' });
    const w = parseQuery('this week', now);
    expect(w.from! <= '2026-12-13' && w.to! >= '2026-12-13').toBe(true);
  });

  it('filters items', () => {
    const item = {
      date: '2026-12-10',
      amount: 450_00,
      tags: ['work'],
      haystack: 'swiggy food – self',
      accountHaystack: 'icici ••0011',
    };
    expect(matchesQuery(item, parseQuery('swiggy', now))).toBe(true);
    expect(matchesQuery(item, parseQuery('swiggy >500', now))).toBe(false);
    expect(matchesQuery(item, parseQuery('#work this month', now))).toBe(true);
    expect(matchesQuery(item, parseQuery('@union', now))).toBe(false);
    expect(matchesQuery(item, parseQuery('last month', now))).toBe(false);
  });
});

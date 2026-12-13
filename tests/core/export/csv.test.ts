import { csvCell, txnsToCsv } from '../../../src/core/export/csv';

describe('csv export', () => {
  it('quotes and neutralises formulas', () => {
    expect(csvCell('Chai, Point')).toBe('"Chai, Point"');
    expect(csvCell('He said "hi"')).toBe('"He said ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91')).toBe("'+91");
    expect(csvCell('-5')).toBe("'-5");
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell(null)).toBe('');
  });

  it('writes a header and rupees', () => {
    const out = txnsToCsv([
      {
        date: '2026-12-03',
        time: '12:37',
        direction: 'debit',
        amount: 149900,
        kind: 'emi',
        payee: 'Snapmint',
        category: 'EMI',
        account: 'Union 0002',
        method: 'nach',
        note: null,
        tags: ['loan'],
      },
    ]);
    expect(out.split('\r\n')[0]).toBe(
      'Date,Time,Type,Amount (INR),Kind,Paid to / from,Category,Account,Method,Note,Tags',
    );
    expect(out.split('\r\n')[1]).toBe('2026-12-03,12:37,Out,1499.00,emi,Snapmint,EMI,Union 0002,nach,,#loan');
  });
});

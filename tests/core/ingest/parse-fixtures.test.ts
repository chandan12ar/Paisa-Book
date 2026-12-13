import path from 'node:path';

import { analyse } from '../../../src/core/ingest/analyse';
import { FIXTURE_DIR, RECEIVED_AT, loadAll, type Fixture } from './fixtures';

const KEYMAP: Record<string, string> = {
  amount: 'amountPaise',
  last4: 'accountLast4',
  card: 'cardLast4',
  merchant: 'merchantRaw',
  vpa: 'vpa',
  ref: 'reference',
  date: 'dateISO',
  time: 'time',
  channel: 'channel',
  bank: 'bankHint',
};

function actualFor(f: Fixture): Record<string, unknown> {
  const a = analyse(f.text, RECEIVED_AT, f.sender);
  const out: Record<string, unknown> = { class: a.cls };
  for (const [k, field] of Object.entries(KEYMAP))
    out[k] = a.parsed ? (a.parsed as unknown as Record<string, unknown>)[field] : undefined;
  out.bal = a.parsed?.availableBalancePaise ?? a.balance?.balancePaise ?? null;
  if (a.balance) out.last4 = a.balance.accountLast4;
  return out;
}

function mismatches(f: Fixture): string[] {
  const actual = actualFor(f);
  return Object.entries(f.expect)
    .filter(([k, v]) => actual[k] !== v)
    .map(([k, v]) => `${k}: expected ${JSON.stringify(v)}, got ${JSON.stringify(actual[k])}`);
}

const fixtures = loadAll();
const real = loadAll(path.join(FIXTURE_DIR, 'real'));

describe('SMS fixtures', () => {
  test('there are at least 15 per bank profile and 40 generic', () => {
    const count = (file: string) => fixtures.filter((f) => f.file === file).length;
    for (const bank of ['unionbank', 'icici', 'hdfc', 'sbi', 'axis', 'kotak', 'phonepe'])
      expect(count(`${bank}.txt`)).toBeGreaterThanOrEqual(15);
    expect(count('generic.txt')).toBeGreaterThanOrEqual(40);
  });

  test.each(fixtures.map((f) => [`${f.file} #${f.index + 1}`, f] as const))('%s', (_name, f) => {
    expect(mismatches(f)).toEqual([]);
  });

  test('OTP messages never come back with any parsed text', () => {
    for (const f of fixtures.filter((x) => x.expect.class === 'otp')) {
      const a = analyse(f.text, RECEIVED_AT, f.sender);
      expect(a.parsed).toBeNull();
      expect(a.balance).toBeNull();
    }
  });

  (real.length ? test : test.skip)('redacted real samples (tests/fixtures/sms/real, not committed)', () => {
    const failures = real.map((f) => [f.file, f.index, mismatches(f)] as const).filter(([, , m]) => m.length);
    expect(failures).toEqual([]);
  });
});

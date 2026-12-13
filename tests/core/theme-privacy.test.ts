import { redact } from '../../src/security/privacy';
import { dark, light } from '../../src/ui/theme/colors';
import { contrastRatio } from '../../src/ui/theme/contrast';

describe('theme contrast (WCAG AA ≥ 4.5:1 for text)', () => {
  for (const [name, c] of [
    ['dark', dark],
    ['light', light],
  ] as const) {
    test(`${name} text tokens on bg/surface`, () => {
      for (const fg of [c.text, c.text2, c.text3, c.primary, c.success, c.danger, c.warning]) {
        expect(contrastRatio(fg, c.surface)).toBeGreaterThanOrEqual(4.5);
      }
      for (const fg of [c.text, c.text2]) expect(contrastRatio(fg, c.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.onPrimary, c.primaryFill)).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('redact', () => {
  test('masks amounts, VPAs, numbers', () => {
    const out = redact('Rs.1,499.00 debited A/c XX0902 to swiggy@icici ref 412345678901 call 9876543210');
    expect(out).not.toMatch(/1,499|swiggy@icici|412345678901|9876543210/);
    expect(out).toContain('[amt]');
    expect(out).toContain('[vpa]');
  });
});

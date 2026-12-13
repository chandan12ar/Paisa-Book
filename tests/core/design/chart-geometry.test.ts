import { arcs, foldSlices, niceMax, ringPath } from '../../../src/ui/charts/geometry';

describe('chart geometry', () => {
  it('arcs cover the whole circle in proportion', () => {
    const a = arcs([
      { key: 'a', value: 300 },
      { key: 'b', value: 100 },
      { key: 'z', value: 0 },
    ]);
    expect(a.map((x) => x.key)).toEqual(['a', 'b']);
    expect(a[0]!.share).toBeCloseTo(0.75);
    expect(a[1]!.end).toBeCloseTo(Math.PI * 2);
    expect(arcs([])).toEqual([]);
  });

  it('draws a ring path, and a full ring as two halves', () => {
    expect(ringPath(50, 50, 30, 50, 0, Math.PI)).toMatch(/^M50\.00 0\.00 A50 50/);
    expect(ringPath(50, 50, 30, 50, 0, Math.PI * 2).match(/M/g)).toHaveLength(2);
  });

  it('folds small slices into Other so a chart never needs a 9th colour', () => {
    const items = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, value: 100 - i }));
    const f = foldSlices(items, 6, (rest) => ({ key: 'other', value: rest.reduce((a, r) => a + r.value, 0) }));
    expect(f).toHaveLength(6);
    expect(f[5]!.key).toBe('other');
    expect(f.reduce((a, s) => a + s.value, 0)).toBe(items.reduce((a, s) => a + s.value, 0));
  });

  it('rounds a scale up to a tidy number', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(730)).toBe(1000);
    expect(niceMax(180)).toBe(200);
    expect(niceMax(2400)).toBe(2500);
  });
});

/** Pure chart maths, kept apart from React so it can be unit-tested. */

export interface Slice {
  key: string;
  value: number;
}

export interface Arc {
  key: string;
  start: number; // radians, 0 = 12 o'clock, clockwise
  end: number;
  share: number; // 0..1
}

/** Turns values into arcs round a circle. Zero and negative values are dropped. */
export function arcs(slices: readonly Slice[]): Arc[] {
  const items = slices.filter((s) => s.value > 0);
  const total = items.reduce((a, s) => a + s.value, 0);
  if (total <= 0) return [];
  let at = 0;
  return items.map((s) => {
    const share = s.value / total;
    const arc = { key: s.key, start: at, end: at + share * Math.PI * 2, share };
    at = arc.end;
    return arc;
  });
}

function point(cx: number, cy: number, r: number, a: number): [number, number] {
  return [cx + r * Math.sin(a), cy - r * Math.cos(a)];
}

/** SVG path for a ring segment between radii ri and ro. A full circle is drawn as two halves. */
export function ringPath(cx: number, cy: number, ri: number, ro: number, start: number, end: number): string {
  const sweep = end - start;
  if (sweep >= Math.PI * 2 - 1e-6) {
    const mid = start + Math.PI;
    return `${ringPath(cx, cy, ri, ro, start, mid)} ${ringPath(cx, cy, ri, ro, mid, start + Math.PI * 2 - 1e-4)}`;
  }
  const large = sweep > Math.PI ? 1 : 0;
  const [x0, y0] = point(cx, cy, ro, start);
  const [x1, y1] = point(cx, cy, ro, end);
  const [x2, y2] = point(cx, cy, ri, end);
  const [x3, y3] = point(cx, cy, ri, start);
  const f = (n: number) => n.toFixed(2);
  return [
    `M${f(x0)} ${f(y0)}`,
    `A${ro} ${ro} 0 ${large} 1 ${f(x1)} ${f(y1)}`,
    `L${f(x2)} ${f(y2)}`,
    `A${ri} ${ri} 0 ${large} 0 ${f(x3)} ${f(y3)}`,
    'Z',
  ].join(' ');
}

/** Keeps the biggest n slices and folds the rest into one "Other" slice, so a chart never needs a 9th colour. */
export function foldSlices<T extends Slice>(items: readonly T[], n: number, other: (rest: T[]) => T): T[] {
  const sorted = [...items].filter((i) => i.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= n) return sorted;
  const rest = sorted.slice(n - 1);
  return [...sorted.slice(0, n - 1), other(rest)];
}

/** A tidy top for a bar chart's scale: 1, 2 or 5 times a power of ten, at or above the max. */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= max) return m * p;
  return 10 * p;
}

/**
 * ULID-style ids (26 chars, Crockford base32, time-sortable).
 * The random source is pluggable so this file stays free of Expo imports:
 * the app sets it from expo-crypto at startup; tests and Node use globalThis.crypto.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

type RandomFill = (bytes: Uint8Array) => Uint8Array;

let fill: RandomFill | null = null;

export function setRandomSource(fn: RandomFill): void {
  fill = fn;
}

export function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (fill) return fill(out);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) return c.getRandomValues(out);
  throw new Error('No secure random source configured');
}

let lastTime = -1;
let lastRandom: number[] = [];

/** Monotonic ULID. */
export function ulid(now: number = Date.now()): string {
  let time = '';
  let t = now;
  for (let i = 0; i < 10; i++) {
    time = ALPHABET[t % 32] + time;
    t = Math.floor(t / 32);
  }
  let rnd: number[];
  if (now === lastTime) {
    rnd = [...lastRandom];
    for (let i = rnd.length - 1; i >= 0; i--) {
      if (rnd[i]! < 31) {
        rnd[i] = rnd[i]! + 1;
        break;
      }
      rnd[i] = 0;
    }
  } else {
    const bytes = randomBytes(16);
    rnd = Array.from(bytes, (b) => b % 32);
  }
  lastTime = now;
  lastRandom = rnd;
  return time + rnd.map((n) => ALPHABET[n]).join('');
}

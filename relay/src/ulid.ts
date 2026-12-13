const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
let lastT = -1;
let lastR: number[] = [];

function encodeTime(t: number): string {
  let out = '';
  for (let i = 0; i < 10; i++) {
    out = A[t % 32] + out;
    t = Math.floor(t / 32);
  }
  return out;
}

/** Monotonic ULID so ids sort in arrival order (pull uses the id as its cursor). */
export function ulid(now = Date.now()): string {
  let r: number[];
  if (now <= lastT) {
    now = lastT;
    r = [...lastR];
    for (let i = r.length - 1; i >= 0; i--) {
      if (r[i]! < 31) {
        r[i] = r[i]! + 1;
        break;
      }
      r[i] = 0;
    }
  } else {
    r = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b % 32);
  }
  lastT = now;
  lastR = r;
  return encodeTime(now) + r.map((n) => A[n]).join('');
}

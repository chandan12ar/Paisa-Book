// Generates test/vectors.json: an independent reference implementation of the relay's ECIES using Node's WebCrypto.
// The Worker test (test/vectors.test.ts) must reproduce every ciphertext byte-for-byte, and the app's Jest test
// (tests/relay-app/vectors.test.ts) must decrypt every one with @noble. Run: node scripts/make-vectors.mjs
import { webcrypto as c } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const enc = new TextEncoder();
const b64u = (b) => Buffer.from(b).toString('base64url');

async function kp() {
  const k = await c.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { pub: new Uint8Array(await c.subtle.exportKey('raw', k.publicKey)), jwk: await c.subtle.exportKey('jwk', k.privateKey), key: k };
}

const device = await kp();
const cases = [
  { id: '01JTEST00000000000000000001', text: 'Rs.1,499.00 debited from A/c XX0042 to SNAPMINT on 06-12-26. UPI Ref TEST000000000001' },
  { id: '01JTEST00000000000000000002', text: 'INR 52,000.00 credited to a/c **0007 by NEFT SALARY TEST CORP. Avl Bal INR 61,234.50' },
  { id: '01JTEST00000000000000000003', text: 'ಖಾತೆ ₹250 debited (Kannada + emoji 🧾) test' },
];
const vectors = [];
for (const tc of cases) {
  const eph = await kp();
  const iv = c.getRandomValues(new Uint8Array(12));
  const plaintext = JSON.stringify({ v: 1, text: tc.text, sender: 'TESTBK', ts: null, receivedAt: '2026-12-06T03:30:00.000Z' });
  const devPub = await c.subtle.importKey('raw', device.pub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = await c.subtle.deriveBits({ name: 'ECDH', public: devPub }, eph.key.privateKey, 256);
  const hk = await c.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
  const aes = await c.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: eph.pub, info: enc.encode('paisa-book-relay-v1') }, hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const ct = new Uint8Array(await c.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tc.id) }, aes, enc.encode(plaintext)));
  vectors.push({ id: tc.id, ephPrivateJwk: eph.jwk, eph: b64u(eph.pub), iv: b64u(iv), ct: b64u(ct), plaintext });
}
const out = {
  note: 'Synthetic keys and messages for tests only. Never use these keys anywhere else.',
  devicePublicKey: b64u(device.pub),
  devicePrivateJwk: device.jwk,
  devicePrivateKey: Buffer.from(device.jwk.d, 'base64url').toString('hex'),
  vectors,
};
writeFileSync(new URL('../test/vectors.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`wrote ${vectors.length} vectors`);

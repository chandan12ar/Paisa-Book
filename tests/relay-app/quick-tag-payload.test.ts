import { gcm } from '@noble/ciphers/aes.js';
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes } from '@noble/hashes/utils.js';

import data from '../../relay/test/vectors.json';
import { parseCaptureTags } from '../../src/core/quicktag/tags';
import { generateDeviceKeyPair, HKDF_INFO, openSealed } from '../../src/relay/crypto';
import { fromBase64, toBase64Url } from '../../src/security/base64';

/** Seals like the Worker does (ECDH P-256 → HKDF-SHA-256 → AES-GCM, AAD = id). */
function seal(devicePubB64: string, id: string, plaintext: string) {
  const ephSk = p256.utils.randomSecretKey();
  const ephPub = p256.getPublicKey(ephSk, false);
  const shared = p256.getSharedSecret(ephSk, fromBase64(devicePubB64), true).subarray(1);
  const key = hkdf(sha256, shared, ephPub, utf8ToBytes(HKDF_INFO), 32);
  const iv = new Uint8Array(12).fill(3);
  const ct = gcm(key, iv, utf8ToBytes(id)).encrypt(utf8ToBytes(plaintext));
  return { id, eph: toBase64Url(ephPub), iv: toBase64Url(iv), ct: toBase64Url(ct) };
}

describe('relay payload with Quick tag answers', () => {
  test('older messages (the shared vectors) carry no answers', () => {
    for (const v of data.vectors) {
      const msg = openSealed(data.devicePrivateKey, { id: v.id, eph: v.eph, iv: v.iv, ct: v.ct });
      expect(parseCaptureTags(msg)).toBeNull();
    }
  });

  test('new messages carry category, for whom and note inside the encryption', () => {
    const k = generateDeviceKeyPair();
    const plaintext = JSON.stringify({
      v: 1,
      text: 'Rs.640.00 debited from A/c XX0042 to TEST CAFE UPI Ref TEST640001',
      sender: null,
      ts: '2026-12-13T10:00:00+05:30',
      receivedAt: '2026-12-13T04:30:01.000Z',
      category: 'Food',
      forWhom: 'Friends',
      note: 'TEST team lunch',
    });
    const item = seal(k.publicKeyB64, '01JTEST0000000000000000QT1', plaintext);
    expect(item.ct).not.toContain('Friends');
    const msg = openSealed(k.privateKeyHex, item);
    expect(msg.text).toContain('debited');
    expect(parseCaptureTags(msg)).toEqual({ category: 'Food', forWhom: 'friends', note: 'TEST team lunch' });
  });

  test('odd values from a hand-built Shortcut are dropped, not trusted', () => {
    const k = generateDeviceKeyPair();
    const item = seal(
      k.publicKeyB64,
      '01JTEST0000000000000000QT2',
      JSON.stringify({
        v: 1,
        text: 'Rs.1 debited test',
        sender: null,
        ts: null,
        receivedAt: 'x',
        forWhom: 'boss',
        category: 3,
      }),
    );
    expect(parseCaptureTags(openSealed(k.privateKeyHex, item))).toBeNull();
  });
});

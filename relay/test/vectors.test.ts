import { describe, expect, it } from 'vitest';

import { fromB64Url } from '../src/b64';
import { importDevicePublicKey, sealWith } from '../src/crypto';
import data from './vectors.json';

describe('shared test vectors', () => {
  it('the Worker reproduces every reference ciphertext byte-for-byte', async () => {
    const devicePub = await importDevicePublicKey(data.devicePublicKey);
    for (const v of data.vectors) {
      const privateKey = await crypto.subtle.importKey('jwk', v.ephPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const publicKey = await crypto.subtle.importKey('raw', fromB64Url(v.eph), { name: 'ECDH', namedCurve: 'P-256' }, true, []);
      const sealed = await sealWith(devicePub, { privateKey, publicKey }, fromB64Url(v.iv), v.id, v.plaintext);
      expect(sealed).toEqual({ eph: v.eph, iv: v.iv, ct: v.ct });
    }
  });
});

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { sha256, toHex } from './sha256';

describe('sha256 fallback', () => {
  it('matches the FIPS 180-4 test vectors', () => {
    const enc = new TextEncoder();
    expect(toHex(sha256(enc.encode('')))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(toHex(sha256(enc.encode('abc')))).toBe(createHash('sha256').update('abc').digest('hex'));
  });
  it('matches node:crypto across block boundaries and binary data', () => {
    for (const n of [1, 55, 56, 63, 64, 65, 119, 120, 128, 1000, 70_000]) {
      const buf = new Uint8Array(n);
      for (let i = 0; i < n; i++) buf[i] = (i * 131 + n * 7) & 0xff;
      expect(toHex(sha256(buf))).toBe(createHash('sha256').update(buf).digest('hex'));
    }
  });
});

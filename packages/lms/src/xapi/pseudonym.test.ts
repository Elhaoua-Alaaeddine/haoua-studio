import { describe, expect, it } from 'vitest';
import { hex, hmacSha256, newPseudonymSecret, pseudonym, sha256, utf8 } from './pseudonym';

// Pseudonyms for an LRS (ADR 0039, follow-up of 24 Nov), checked against the published vectors.

describe('SHA-256 and HMAC-SHA-256', () => {
  it('matches FIPS 180-4’s examples', () => {
    expect(hex(sha256(utf8('abc')))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hex(sha256(utf8('')))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    // Two blocks.
    expect(hex(sha256(utf8('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')))).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('matches RFC 4231’s test cases', () => {
    expect(hex(hmacSha256(utf8('Jefe'), utf8('what do ya want for nothing?')))).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
    // A key longer than a block is hashed first (test case 6).
    const longKey = new Uint8Array(131).fill(0xaa);
    expect(
      hex(hmacSha256(longKey, utf8('Test Using Larger Than Block-Size Key - Hash Key First'))),
    ).toBe('60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54');
  });

  it('encodes Arabic and other text as UTF-8', () => {
    expect(Array.from(utf8('aé€😀'))).toEqual([
      0x61, 0xc3, 0xa9, 0xe2, 0x82, 0xac, 0xf0, 0x9f, 0x98, 0x80,
    ]);
  });
});

describe('pseudonyms', () => {
  it('give a learner the same 32 characters every time, and another client other ones', () => {
    const one = pseudonym('client-a-secret', 'sara.ali@client.example');
    expect(one).toMatch(/^[0-9a-f]{32}$/);
    expect(pseudonym('client-a-secret', 'sara.ali@client.example')).toBe(one);
    expect(pseudonym('client-b-secret', 'sara.ali@client.example')).not.toBe(one);
    expect(pseudonym('client-a-secret', 'omar@client.example')).not.toBe(one);
    expect(one).not.toContain('sara');
  });

  it('makes a new random secret each time', () => {
    const secret = newPseudonymSecret();
    expect(secret).toMatch(/^[0-9a-f]{32}$/);
    expect(newPseudonymSecret()).not.toBe(secret);
  });
});

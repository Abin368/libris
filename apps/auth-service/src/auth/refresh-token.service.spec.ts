import { RefreshTokenService } from './refresh-token.service.js';

describe('RefreshTokenService', () => {
  const service = new RefreshTokenService();

  it('generates a 256-bit base64url token and its SHA-256 hex hash', () => {
    const { token, tokenHash } = service.generate();

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, 'base64url')).toHaveLength(32);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenHash).toBe(service.hash(token));
    expect(tokenHash).not.toContain(token);
  });

  it('does not repeat tokens', () => {
    const tokens = new Set(
      Array.from({ length: 1000 }, () => service.generate().token),
    );

    expect(tokens.size).toBe(1000);
  });

  it('generates unique RFC 4122 v4 UUIDs for token families', () => {
    const families = new Set(
      Array.from({ length: 1000 }, () => service.generateFamilyId()),
    );

    expect(families.size).toBe(1000);
    for (const familyId of families) {
      expect(familyId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    }
  });

  it('hashes deterministically (known SHA-256 vector)', () => {
    expect(service.hash('abc')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('accepts only well-formed tokens', () => {
    expect(service.isWellFormed(service.generate().token)).toBe(true);
    for (const value of [
      undefined,
      null,
      42,
      '',
      'short',
      'a'.repeat(44),
      `${'a'.repeat(42)}!`,
      `${'a'.repeat(42)} `,
    ]) {
      expect(service.isWellFormed(value)).toBe(false);
    }
  });
});

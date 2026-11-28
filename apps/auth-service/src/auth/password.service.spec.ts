import { verify } from 'argon2';

import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('produces an Argon2id hash that verifies against the password', async () => {
    const password = 'StrongPassword123!';

    const hash = await service.hash(password);

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    expect(hash).not.toContain(password);
    await expect(verify(hash, password)).resolves.toBe(true);
    await expect(verify(hash, `${password} `)).resolves.toBe(false);
  });

  it('uses a random salt, so equal passwords produce different hashes', async () => {
    const [first, second] = await Promise.all([
      service.hash('StrongPassword123!'),
      service.hash('StrongPassword123!'),
    ]);

    expect(first).not.toBe(second);
  });

  describe('verify', () => {
    it('accepts the right password and rejects any other', async () => {
      const password = 'StrongPassword123!';
      const hash = await service.hash(password);

      await expect(service.verify(hash, password)).resolves.toBe(true);
      await expect(service.verify(hash, 'WrongPassword123!')).resolves.toBe(
        false,
      );
      await expect(service.verify(hash, `${password} `)).resolves.toBe(false);
    });

    it('returns false for a malformed stored hash instead of throwing', async () => {
      await expect(service.verify('not-a-hash', 'whatever')).resolves.toBe(
        false,
      );
    });

    it('returns false for a missing account (null hash)', async () => {
      await expect(service.verify(null, 'StrongPassword123!')).resolves.toBe(
        false,
      );
    });

    it('does comparable work for a missing account as for a wrong password', async () => {
      const hash = await service.hash('StrongPassword123!');
      await service.verify(null, 'warm-up'); // creates the dummy hash once

      const time = async (fn: () => Promise<boolean>) => {
        const start = performance.now();
        await fn();
        return performance.now() - start;
      };
      const wrongPassword = await time(() => service.verify(hash, 'nope-nope'));
      const missingAccount = await time(() =>
        service.verify(null, 'nope-nope'),
      );

      // Both run a full Argon2id verification, so neither is anywhere near 0.
      expect(missingAccount).toBeGreaterThan(wrongPassword / 4);
    });
  });
});

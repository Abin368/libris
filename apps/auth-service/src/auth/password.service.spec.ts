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
});

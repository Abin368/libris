import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';
import { argon2id, hash, verify } from 'argon2';

/**
 * Argon2id parameters following the OWASP Password Storage Cheat Sheet
 * (19 MiB memory, 2 iterations, 1 degree of parallelism).
 */
const ARGON2_OPTIONS = {
  type: argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * Password hashing boundary. Returns a self-describing PHC string
 * (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`) with a random salt.
 * Neither passwords nor hashes are ever logged here.
 */
@Injectable()
export class PasswordService {
  // Lazily created hash of a random password, used to spend the same time on
  // unknown accounts as on known ones.
  private dummyHash?: Promise<string>;

  hash(plainPassword: string): Promise<string> {
    return hash(plainPassword, ARGON2_OPTIONS);
  }

  /**
   * Verifies `plainPassword` against a stored hash. Pass `null` when the
   * account does not exist: a full Argon2 verification still runs (against a
   * dummy hash) so response time does not reveal which emails are registered,
   * and the result is always `false`. A malformed stored hash is also `false`.
   */
  async verify(
    storedHash: string | null,
    plainPassword: string,
  ): Promise<boolean> {
    if (storedHash === null) {
      this.dummyHash ??= this.hash(randomBytes(32).toString('hex'));
      await verify(await this.dummyHash, plainPassword).catch(() => false);
      return false;
    }

    try {
      return await verify(storedHash, plainPassword);
    } catch {
      return false;
    }
  }
}

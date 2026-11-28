import { Injectable } from '@nestjs/common';
import { argon2id, hash } from 'argon2';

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
  hash(plainPassword: string): Promise<string> {
    return hash(plainPassword, ARGON2_OPTIONS);
  }
}

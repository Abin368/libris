import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { Injectable } from '@nestjs/common';

export interface GeneratedRefreshToken {
  /** The opaque value given to the client. Never store or log it. */
  token: string;
  /** SHA-256 hex digest; the only form that is persisted. */
  tokenHash: string;
}

const TOKEN_BYTES = 32; // 256 bits of entropy
// 32 bytes encode to 43 base64url characters.
const WELL_FORMED_TOKEN = /^[A-Za-z0-9_-]{43}$/;

/**
 * Creates and hashes opaque refresh tokens. The tokens are random with 256
 * bits of entropy, so a fast unsalted SHA-256 is sufficient (and lets the
 * database look a session up by hash); slow password hashing is not needed.
 */
@Injectable()
export class RefreshTokenService {
  generate(): GeneratedRefreshToken {
    const token = randomBytes(TOKEN_BYTES).toString('base64url');
    return { token, tokenHash: this.hash(token) };
  }

  /** Mints a unique identifier shared by all rotations of one login session. */
  generateFamilyId(): string {
    return randomUUID();
  }

  hash(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  /** Cheap shape check so garbage input never reaches the database. */
  isWellFormed(token: unknown): token is string {
    return typeof token === 'string' && WELL_FORMED_TOKEN.test(token);
  }
}

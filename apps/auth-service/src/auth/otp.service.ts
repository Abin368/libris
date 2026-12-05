import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';

import { AuthSettings } from './auth-settings.js';

const OTP_DIGITS = 6;
const OTP_MAX = 1_000_000;

/**
 * Cryptographically secure six-digit OTP generation and HMAC hashing.
 * Plaintext OTPs are never logged or persisted.
 */
@Injectable()
export class OtpService {
  constructor(@Inject(AuthSettings) private readonly settings: AuthSettings) {}

  /** Uniform six-digit code in `[000000, 999999]`, zero-padded. */
  generate(): string {
    return String(randomInt(0, OTP_MAX)).padStart(OTP_DIGITS, '0');
  }

  hash(otp: string): string {
    return createHmac('sha256', this.settings.otpHashPepper)
      .update(otp)
      .digest('hex');
  }

  /**
   * Constant-time compare of a presented OTP against a stored HMAC hex digest.
   */
  verify(otp: string, storedHash: string): boolean {
    if (!/^\d{6}$/.test(otp)) {
      return false;
    }
    const presented = Buffer.from(this.hash(otp), 'utf8');
    const expected = Buffer.from(storedHash, 'utf8');
    if (presented.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(presented, expected);
  }
}

import { HttpException, HttpStatus } from '@nestjs/common';

import { AdminCreateRateLimiter } from './admin-create-rate-limiter.js';

describe('AdminCreateRateLimiter', () => {
  let limiter: AdminCreateRateLimiter;

  beforeEach(() => {
    limiter = new AdminCreateRateLimiter();
  });

  it('allows requests under the limit for a creator', () => {
    expect(() => limiter.assertAllowed('admin-1')).not.toThrow();
    expect(() => limiter.assertAllowed('admin-1')).not.toThrow();
  });

  it('rate-limits one creator without blocking another', () => {
    for (let i = 0; i < 10; i += 1) {
      limiter.assertAllowed('admin-1');
    }

    expect(() => limiter.assertAllowed('admin-1')).toThrow(HttpException);
    try {
      limiter.assertAllowed('admin-1');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    expect(() => limiter.assertAllowed('admin-2')).not.toThrow();
  });
});

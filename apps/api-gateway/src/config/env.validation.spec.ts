import { envValidationSchema } from './env.validation.js';

describe('envValidationSchema', () => {
  const valid = {
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5435',
    AUTH_SERVICE_URL: 'http://localhost:3001',
    USER_SERVICE_URL: 'http://localhost:3002',
    BOOK_CATALOG_SERVICE_URL: 'http://localhost:3003',
    READING_SERVICE_URL: 'http://localhost:3005',
    REVIEW_SERVICE_URL: 'http://localhost:3006',
    SOCIAL_SERVICE_URL: 'http://localhost:3007',
    RECOMMENDATION_SERVICE_URL: 'http://localhost:3008',
    NOTIFICATION_SERVICE_URL: 'http://localhost:3009',
  };

  const validate = (overrides: Record<string, string | undefined> = {}) =>
    envValidationSchema.validate({ ...valid, ...overrides });

  it('applies defaults for PORT and AUTH_SERVICE_TIMEOUT_MS', () => {
    const { error, value } = validate();

    expect(error).toBeUndefined();
    expect(value.PORT).toBe(3000);
    expect(value.AUTH_SERVICE_TIMEOUT_MS).toBe(5000);
  });

  it('requires AUTH_SERVICE_URL', () => {
    expect(validate({ AUTH_SERVICE_URL: undefined }).error).toBeDefined();
  });

  it.each(['localhost:3001', 'ftp://localhost:3001', 'not a url'])(
    'rejects AUTH_SERVICE_URL=%s',
    (url) => {
      expect(validate({ AUTH_SERVICE_URL: url }).error).toBeDefined();
    },
  );

  it('coerces a numeric AUTH_SERVICE_TIMEOUT_MS string', () => {
    expect(
      validate({ AUTH_SERVICE_TIMEOUT_MS: '2500' }).value
        .AUTH_SERVICE_TIMEOUT_MS,
    ).toBe(2500);
  });

  it.each(['0', '50', '60001', 'abc', '1.5'])(
    'rejects AUTH_SERVICE_TIMEOUT_MS=%s',
    (timeout) => {
      expect(
        validate({ AUTH_SERVICE_TIMEOUT_MS: timeout }).error,
      ).toBeDefined();
    },
  );

  describe('user-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.USER_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires USER_SERVICE_URL', () => {
      expect(validate({ USER_SERVICE_URL: undefined }).error).toBeDefined();
    });

    it.each(['http://localhost:3002', 'https://users.internal:8443'])(
      'accepts USER_SERVICE_URL=%s',
      (url) => {
        expect(validate({ USER_SERVICE_URL: url }).error).toBeUndefined();
      },
    );

    it.each(['localhost:3002', 'ftp://localhost:3002', 'not a url', ''])(
      'rejects USER_SERVICE_URL=%j',
      (url) => {
        expect(validate({ USER_SERVICE_URL: url }).error).toBeDefined();
      },
    );

    it('coerces a numeric USER_SERVICE_TIMEOUT_MS string', () => {
      expect(
        validate({ USER_SERVICE_TIMEOUT_MS: '2500' }).value
          .USER_SERVICE_TIMEOUT_MS,
      ).toBe(2500);
    });

    it.each(['100', '60000'])('accepts USER_SERVICE_TIMEOUT_MS=%s', (t) => {
      expect(validate({ USER_SERVICE_TIMEOUT_MS: t }).error).toBeUndefined();
    });

    it.each(['0', '99', '60001', 'abc', '1.5'])(
      'rejects USER_SERVICE_TIMEOUT_MS=%s',
      (timeout) => {
        expect(
          validate({ USER_SERVICE_TIMEOUT_MS: timeout }).error,
        ).toBeDefined();
      },
    );
  });

  describe('book-catalog-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.BOOK_CATALOG_SERVICE_TIMEOUT_MS).toBe(15_000);
    });

    it('requires BOOK_CATALOG_SERVICE_URL', () => {
      expect(
        validate({ BOOK_CATALOG_SERVICE_URL: undefined }).error,
      ).toBeDefined();
    });

    it.each(['http://localhost:3003', 'https://books.internal:8443'])(
      'accepts BOOK_CATALOG_SERVICE_URL=%s',
      (url) => {
        expect(
          validate({ BOOK_CATALOG_SERVICE_URL: url }).error,
        ).toBeUndefined();
      },
    );

    it.each(['localhost:3003', 'ftp://localhost:3003', 'not a url', ''])(
      'rejects BOOK_CATALOG_SERVICE_URL=%j',
      (url) => {
        expect(
          validate({ BOOK_CATALOG_SERVICE_URL: url }).error,
        ).toBeDefined();
      },
    );

    it('coerces a numeric BOOK_CATALOG_SERVICE_TIMEOUT_MS string', () => {
      expect(
        validate({ BOOK_CATALOG_SERVICE_TIMEOUT_MS: '2500' }).value
          .BOOK_CATALOG_SERVICE_TIMEOUT_MS,
      ).toBe(2500);
    });

    it.each(['100', '60000'])(
      'accepts BOOK_CATALOG_SERVICE_TIMEOUT_MS=%s',
      (t) => {
        expect(
          validate({ BOOK_CATALOG_SERVICE_TIMEOUT_MS: t }).error,
        ).toBeUndefined();
      },
    );

    it.each(['0', '99', '60001', 'abc', '1.5'])(
      'rejects BOOK_CATALOG_SERVICE_TIMEOUT_MS=%s',
      (timeout) => {
        expect(
          validate({ BOOK_CATALOG_SERVICE_TIMEOUT_MS: timeout }).error,
        ).toBeDefined();
      },
    );
  });

  describe('reading-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.READING_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires READING_SERVICE_URL', () => {
      expect(validate({ READING_SERVICE_URL: undefined }).error).toBeDefined();
    });

    it.each(['http://localhost:3005', 'https://reading.internal:8443'])(
      'accepts READING_SERVICE_URL=%s',
      (url) => {
        expect(validate({ READING_SERVICE_URL: url }).error).toBeUndefined();
      },
    );

    it.each(['localhost:3005', 'ftp://localhost:3005', 'not a url', ''])(
      'rejects READING_SERVICE_URL=%j',
      (url) => {
        expect(validate({ READING_SERVICE_URL: url }).error).toBeDefined();
      },
    );
  });

  describe('review-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.REVIEW_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires REVIEW_SERVICE_URL', () => {
      expect(validate({ REVIEW_SERVICE_URL: undefined }).error).toBeDefined();
    });

    it.each(['http://localhost:3006', 'https://review.internal:8443'])(
      'accepts REVIEW_SERVICE_URL=%s',
      (url) => {
        expect(validate({ REVIEW_SERVICE_URL: url }).error).toBeUndefined();
      },
    );

    it.each(['localhost:3006', 'ftp://localhost:3006', 'not a url', ''])(
      'rejects REVIEW_SERVICE_URL=%j',
      (url) => {
        expect(validate({ REVIEW_SERVICE_URL: url }).error).toBeDefined();
      },
    );
  });

  describe('social-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.SOCIAL_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires SOCIAL_SERVICE_URL', () => {
      expect(validate({ SOCIAL_SERVICE_URL: undefined }).error).toBeDefined();
    });

    it.each(['http://localhost:3007', 'https://social.internal:8443'])(
      'accepts SOCIAL_SERVICE_URL=%s',
      (url) => {
        expect(validate({ SOCIAL_SERVICE_URL: url }).error).toBeUndefined();
      },
    );

    it.each(['localhost:3007', 'ftp://localhost:3007', 'not a url', ''])(
      'rejects SOCIAL_SERVICE_URL=%j',
      (url) => {
        expect(validate({ SOCIAL_SERVICE_URL: url }).error).toBeDefined();
      },
    );
  });

  describe('recommendation-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.RECOMMENDATION_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires RECOMMENDATION_SERVICE_URL', () => {
      expect(
        validate({ RECOMMENDATION_SERVICE_URL: undefined }).error,
      ).toBeDefined();
    });

    it.each(['http://localhost:3008', 'https://recommend.internal:8443'])(
      'accepts RECOMMENDATION_SERVICE_URL=%s',
      (url) => {
        expect(
          validate({ RECOMMENDATION_SERVICE_URL: url }).error,
        ).toBeUndefined();
      },
    );

    it.each(['localhost:3008', 'ftp://localhost:3008', 'not a url', ''])(
      'rejects RECOMMENDATION_SERVICE_URL=%j',
      (url) => {
        expect(
          validate({ RECOMMENDATION_SERVICE_URL: url }).error,
        ).toBeDefined();
      },
    );
  });

  describe('notification-service', () => {
    it('applies the default timeout', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.NOTIFICATION_SERVICE_TIMEOUT_MS).toBe(5000);
    });

    it('requires NOTIFICATION_SERVICE_URL', () => {
      expect(
        validate({ NOTIFICATION_SERVICE_URL: undefined }).error,
      ).toBeDefined();
    });

    it.each(['http://localhost:3009', 'https://notifications.internal:8443'])(
      'accepts NOTIFICATION_SERVICE_URL=%s',
      (url) => {
        expect(
          validate({ NOTIFICATION_SERVICE_URL: url }).error,
        ).toBeUndefined();
      },
    );

    it.each(['localhost:3009', 'ftp://localhost:3009', 'not a url', ''])(
      'rejects NOTIFICATION_SERVICE_URL=%j',
      (url) => {
        expect(
          validate({ NOTIFICATION_SERVICE_URL: url }).error,
        ).toBeDefined();
      },
    );
  });

  describe('rate limiting', () => {
    it('applies sensible defaults', () => {
      const { error, value } = validate();

      expect(error).toBeUndefined();
      expect(value.AUTH_RATE_LIMIT_LOGIN_LIMIT).toBe(10);
      expect(value.AUTH_RATE_LIMIT_LOGIN_WINDOW_MS).toBe(900_000);
      expect(value.AUTH_RATE_LIMIT_REGISTER_LIMIT).toBe(5);
      expect(value.AUTH_RATE_LIMIT_REGISTER_WINDOW_MS).toBe(3_600_000);
      expect(value.AUTH_RATE_LIMIT_REFRESH_LIMIT).toBe(60);
      expect(value.AUTH_RATE_LIMIT_REFRESH_WINDOW_MS).toBe(900_000);
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT).toBe(5);
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS).toBe(
        3_600_000,
      );
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT).toBe(20);
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS).toBe(
        900_000,
      );
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT).toBe(10);
      expect(value.AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS).toBe(
        900_000,
      );
      expect(value.AUTH_RATE_LIMIT_OAUTH_START_LIMIT).toBe(10);
      expect(value.AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS).toBe(900_000);
      expect(value.AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT).toBe(10);
      expect(value.AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS).toBe(900_000);
      expect(value.AUTH_RATE_LIMIT_STORE_FAILURE_MODE).toBe('closed');
      expect(value.TRUSTED_PROXIES).toBe('');
    });

    it('coerces numeric strings', () => {
      const { error, value } = validate({
        AUTH_RATE_LIMIT_LOGIN_LIMIT: '3',
        AUTH_RATE_LIMIT_LOGIN_WINDOW_MS: '60000',
      });

      expect(error).toBeUndefined();
      expect(value.AUTH_RATE_LIMIT_LOGIN_LIMIT).toBe(3);
      expect(value.AUTH_RATE_LIMIT_LOGIN_WINDOW_MS).toBe(60_000);
    });

    it.each(['0', '-1', '1.5', 'abc', '100001'])(
      'rejects a limit of %s',
      (limit) => {
        for (const name of [
          'AUTH_RATE_LIMIT_LOGIN_LIMIT',
          'AUTH_RATE_LIMIT_REGISTER_LIMIT',
          'AUTH_RATE_LIMIT_REFRESH_LIMIT',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_LIMIT',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_LIMIT',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_LIMIT',
          'AUTH_RATE_LIMIT_OAUTH_START_LIMIT',
          'AUTH_RATE_LIMIT_ADMIN_CREATE_LIMIT',
        ]) {
          expect(validate({ [name]: limit }).error).toBeDefined();
        }
      },
    );

    it.each(['0', '999', '86400001', 'abc'])(
      'rejects a window of %s ms',
      (windowMs) => {
        for (const name of [
          'AUTH_RATE_LIMIT_LOGIN_WINDOW_MS',
          'AUTH_RATE_LIMIT_REGISTER_WINDOW_MS',
          'AUTH_RATE_LIMIT_REFRESH_WINDOW_MS',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_REQUEST_WINDOW_MS',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_VERIFY_WINDOW_MS',
          'AUTH_RATE_LIMIT_PASSWORD_RESET_COMPLETE_WINDOW_MS',
          'AUTH_RATE_LIMIT_OAUTH_START_WINDOW_MS',
          'AUTH_RATE_LIMIT_ADMIN_CREATE_WINDOW_MS',
        ]) {
          expect(validate({ [name]: windowMs }).error).toBeDefined();
        }
      },
    );

    it.each(['open', 'closed'])('accepts failure mode %s', (mode) => {
      expect(
        validate({ AUTH_RATE_LIMIT_STORE_FAILURE_MODE: mode }).error,
      ).toBeUndefined();
    });

    it('rejects an unknown failure mode', () => {
      expect(
        validate({ AUTH_RATE_LIMIT_STORE_FAILURE_MODE: 'maybe' }).error,
      ).toBeDefined();
    });

    it('accepts explicit proxy addresses and ranges', () => {
      expect(
        validate({ TRUSTED_PROXIES: '10.0.0.5, 172.16.0.0/12, ::1' }).error,
      ).toBeUndefined();
    });

    it.each(['*', 'true', '1', 'loopback', '0.0.0.0/0', '::/0', '10.0.0.5,*'])(
      'rejects unrestricted or malformed TRUSTED_PROXIES=%s',
      (proxies) => {
        expect(validate({ TRUSTED_PROXIES: proxies }).error).toBeDefined();
      },
    );
  });
});

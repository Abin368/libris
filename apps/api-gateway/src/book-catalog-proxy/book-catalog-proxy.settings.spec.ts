import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { BookCatalogProxySettings } from './book-catalog-proxy.settings.js';

describe('BookCatalogProxySettings', () => {
  it('reads the base URL and timeout, stripping a trailing slash', () => {
    const config = {
      get: (key: keyof EnvironmentVariables) => {
        if (key === 'BOOK_CATALOG_SERVICE_URL') {
          return 'http://localhost:3003/';
        }
        if (key === 'BOOK_CATALOG_SERVICE_TIMEOUT_MS') {
          return 15_000;
        }
        throw new Error(`unexpected key ${key}`);
      },
    } as ConfigService<EnvironmentVariables, true>;

    const settings = new BookCatalogProxySettings(config);

    expect(settings.baseUrl).toBe('http://localhost:3003');
    expect(settings.timeoutMs).toBe(15_000);
  });
});

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

/**
 * Typed, read-once view of the book-catalog-service connection settings, so no
 * other class touches raw configuration keys.
 */
@Injectable()
export class BookCatalogProxySettings {
  /** Book Catalog Service origin, without a trailing slash. */
  readonly baseUrl: string;
  readonly timeoutMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.baseUrl = config
      .get('BOOK_CATALOG_SERVICE_URL', { infer: true })
      .replace(/\/+$/, '');
    this.timeoutMs = config.get('BOOK_CATALOG_SERVICE_TIMEOUT_MS', {
      infer: true,
    });
  }
}

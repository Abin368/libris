import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

/** Official Google Books volumes collection (no trailing slash). */
export const GOOGLE_BOOKS_VOLUMES_URL =
  'https://www.googleapis.com/books/v1/volumes';

/**
 * Typed, read-once view of Google Books settings. Other classes must not read
 * the raw `GOOGLE_BOOKS_*` keys; the API key must never be logged.
 */
@Injectable()
export class GoogleBooksSettings {
  /** Absolute volumes collection URL (no query string, no trailing slash). */
  readonly volumesUrl: string;
  /** Empty string when no key is configured. */
  readonly apiKey: string;
  readonly timeoutMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.volumesUrl = GOOGLE_BOOKS_VOLUMES_URL;
    this.apiKey = config.get('GOOGLE_BOOKS_API_KEY', { infer: true });
    this.timeoutMs = config.get('GOOGLE_BOOKS_TIMEOUT_MS', { infer: true });
  }
}

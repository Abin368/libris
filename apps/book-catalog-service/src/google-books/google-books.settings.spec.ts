import type { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import {
  GOOGLE_BOOKS_VOLUMES_URL,
  GoogleBooksSettings,
} from './google-books.settings.js';

const settingsFor = (values: Partial<EnvironmentVariables>) =>
  new GoogleBooksSettings({
    get: (key: keyof EnvironmentVariables) => values[key],
  } as unknown as ConfigService<EnvironmentVariables, true>);

describe('GoogleBooksSettings', () => {
  it('reads the API key and timeout from the validated configuration', () => {
    const settings = settingsFor({
      GOOGLE_BOOKS_API_KEY: 'abc',
      GOOGLE_BOOKS_TIMEOUT_MS: 2500,
    });

    expect(settings.apiKey).toBe('abc');
    expect(settings.timeoutMs).toBe(2500);
    expect(settings.volumesUrl).toBe(GOOGLE_BOOKS_VOLUMES_URL);
  });

  it('allows an empty API key (public requests)', () => {
    const settings = settingsFor({
      GOOGLE_BOOKS_API_KEY: '',
      GOOGLE_BOOKS_TIMEOUT_MS: 5000,
    });

    expect(settings.apiKey).toBe('');
  });
});

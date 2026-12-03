import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import { RecommendationProxySettings } from './recommendation-proxy.settings.js';

describe('RecommendationProxySettings', () => {
  it('trims a trailing slash from the base URL', () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'RECOMMENDATION_SERVICE_URL') {
          return 'http://localhost:3008/';
        }
        if (key === 'RECOMMENDATION_SERVICE_TIMEOUT_MS') {
          return 5000;
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const settings = new RecommendationProxySettings(config);
    expect(settings.baseUrl).toBe('http://localhost:3008');
    expect(settings.timeoutMs).toBe(5000);
  });
});

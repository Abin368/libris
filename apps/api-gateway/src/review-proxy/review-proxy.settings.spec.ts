import { describe, expect, it, vi } from 'vitest';

import { ReviewProxySettings } from './review-proxy.settings.js';

describe('ReviewProxySettings', () => {
  it('strips trailing slashes from REVIEW_SERVICE_URL', () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'REVIEW_SERVICE_URL') {
          return 'http://localhost:3006///';
        }
        if (key === 'REVIEW_SERVICE_TIMEOUT_MS') {
          return 5000;
        }
        return undefined;
      }),
    };

    const settings = new ReviewProxySettings(config as never);
    expect(settings.baseUrl).toBe('http://localhost:3006');
    expect(settings.timeoutMs).toBe(5000);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { SocialProxySettings } from './social-proxy.settings.js';

describe('SocialProxySettings', () => {
  it('strips trailing slashes from SOCIAL_SERVICE_URL', () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'SOCIAL_SERVICE_URL') {
          return 'http://localhost:3007///';
        }
        if (key === 'SOCIAL_SERVICE_TIMEOUT_MS') {
          return 5000;
        }
        return undefined;
      }),
    };

    const settings = new SocialProxySettings(config as never);
    expect(settings.baseUrl).toBe('http://localhost:3007');
    expect(settings.timeoutMs).toBe(5000);
  });
});
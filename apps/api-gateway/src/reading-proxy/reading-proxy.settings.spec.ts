import { describe, expect, it, vi } from 'vitest';

import { ReadingProxySettings } from './reading-proxy.settings.js';

describe('ReadingProxySettings', () => {
  it('strips trailing slashes from READING_SERVICE_URL', () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'READING_SERVICE_URL') {
          return 'http://localhost:3005/';
        }
        if (key === 'READING_SERVICE_TIMEOUT_MS') {
          return 5000;
        }
        return undefined;
      }),
    };

    const settings = new ReadingProxySettings(config as never);
    expect(settings.baseUrl).toBe('http://localhost:3005');
    expect(settings.timeoutMs).toBe(5000);
  });
});

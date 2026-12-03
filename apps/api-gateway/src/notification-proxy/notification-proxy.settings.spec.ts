import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import { NotificationProxySettings } from './notification-proxy.settings.js';

describe('NotificationProxySettings', () => {
  it('trims a trailing slash from the base URL', () => {
    const config = {
      get: vi.fn((key: string) => {
        if (key === 'NOTIFICATION_SERVICE_URL') {
          return 'http://localhost:3009/';
        }
        if (key === 'NOTIFICATION_SERVICE_TIMEOUT_MS') {
          return 5000;
        }
        return undefined;
      }),
    } as unknown as ConfigService;

    const settings = new NotificationProxySettings(config);
    expect(settings.baseUrl).toBe('http://localhost:3009');
    expect(settings.timeoutMs).toBe(5000);
  });
});

import { ConfigService } from '@nestjs/config';

import { ServiceTokenSettings } from './service-token.settings.js';

function settingsFrom(
  values: Record<string, string | number>,
): ServiceTokenSettings {
  const config = {
    get: (key: string) => values[key],
  } as ConfigService;
  return new ServiceTokenSettings(config as ConfigService<never, true>);
}

describe('ServiceTokenSettings', () => {
  it('enables S2S when Auth URL and client credentials are present', () => {
    const settings = settingsFrom({
      AUTH_SERVICE_URL: 'http://127.0.0.1:3001',
      AUTH_SERVICE_TIMEOUT_MS: 3000,
      S2S_CLIENT_ID: 'notification-client',
      S2S_CLIENT_SECRET: 'super-secret-value',
    });

    expect(settings.enabled).toBe(true);
    expect(settings.authServiceUrl).toBe('http://127.0.0.1:3001');
    expect(settings).not.toHaveProperty('jwtServicePublicKey');
    expect(settings).not.toHaveProperty('jwtServiceAudience');
    expect(settings).not.toHaveProperty('jwtIssuer');
  });

  it('disables S2S when any credential field is missing', () => {
    const settings = settingsFrom({
      AUTH_SERVICE_URL: 'http://127.0.0.1:3001',
      AUTH_SERVICE_TIMEOUT_MS: 3000,
      S2S_CLIENT_ID: 'notification-client',
      S2S_CLIENT_SECRET: '',
    });

    expect(settings.enabled).toBe(false);
  });
});

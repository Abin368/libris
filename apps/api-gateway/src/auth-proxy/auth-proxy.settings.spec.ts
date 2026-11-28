import type { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { AuthProxySettings } from './auth-proxy.settings.js';

describe('AuthProxySettings', () => {
  const settingsFor = (url: string, timeout = 5000) => {
    const values = { AUTH_SERVICE_URL: url, AUTH_SERVICE_TIMEOUT_MS: timeout };
    const config = {
      get: (key: keyof typeof values) => values[key],
    } as unknown as ConfigService<EnvironmentVariables, true>;
    return new AuthProxySettings(config);
  };

  it('reads the URL and timeout from the validated configuration', () => {
    const settings = settingsFor('http://localhost:3001', 1234);

    expect(settings.baseUrl).toBe('http://localhost:3001');
    expect(settings.timeoutMs).toBe(1234);
  });

  it('strips trailing slashes so paths join without a double slash', () => {
    expect(settingsFor('http://auth:3001/').baseUrl).toBe('http://auth:3001');
    expect(settingsFor('http://auth:3001///').baseUrl).toBe('http://auth:3001');
  });
});

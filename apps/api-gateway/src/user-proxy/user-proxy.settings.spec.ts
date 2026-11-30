import type { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';
import { UserProxySettings } from './user-proxy.settings.js';

describe('UserProxySettings', () => {
  const settingsFor = (url: string, timeout = 5000) => {
    const values = { USER_SERVICE_URL: url, USER_SERVICE_TIMEOUT_MS: timeout };
    const config = {
      get: (key: keyof typeof values) => values[key],
    } as unknown as ConfigService<EnvironmentVariables, true>;
    return new UserProxySettings(config);
  };

  it('reads the URL and timeout from the validated configuration', () => {
    const settings = settingsFor('http://localhost:3002', 1234);

    expect(settings.baseUrl).toBe('http://localhost:3002');
    expect(settings.timeoutMs).toBe(1234);
  });

  it('strips trailing slashes so paths join without a double slash', () => {
    expect(settingsFor('http://users:3002/').baseUrl).toBe('http://users:3002');
    expect(settingsFor('http://users:3002///').baseUrl).toBe(
      'http://users:3002',
    );
  });
});

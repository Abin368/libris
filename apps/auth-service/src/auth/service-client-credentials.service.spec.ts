import { createHash, randomBytes } from 'node:crypto';

import type { AuthSettings } from './auth-settings.js';
import {
  ADMINS_READ_PERMISSION,
  NOTIFICATION_SERVICE_ID,
} from './service-auth.constants.js';
import { ServiceClientCredentialsService } from './service-client-credentials.service.js';

const CLIENT_ID = 'notification-client-test';
const CLIENT_SECRET = randomBytes(32).toString('base64url');
const CLIENT_SECRET_HASH = createHash('sha256')
  .update(CLIENT_SECRET, 'utf8')
  .digest('hex');

describe('ServiceClientCredentialsService', () => {
  const settings = {
    s2sEnabled: true,
    s2sClients: [
      {
        serviceId: NOTIFICATION_SERVICE_ID,
        clientId: CLIENT_ID,
        clientSecretHash: CLIENT_SECRET_HASH,
        permissions: [ADMINS_READ_PERMISSION],
      },
    ],
  } as AuthSettings;
  const service = new ServiceClientCredentialsService(settings);

  it('accepts a valid client id and secret and returns configured identity', () => {
    expect(service.authenticate(CLIENT_ID, CLIENT_SECRET)).toEqual({
      serviceId: NOTIFICATION_SERVICE_ID,
      clientId: CLIENT_ID,
      clientSecretHash: CLIENT_SECRET_HASH,
      permissions: [ADMINS_READ_PERMISSION],
    });
  });

  it('rejects an invalid secret', () => {
    expect(service.authenticate(CLIENT_ID, 'wrong-secret')).toBeNull();
  });

  it('rejects an unknown client id', () => {
    expect(service.authenticate('unknown-client', CLIENT_SECRET)).toBeNull();
  });

  it('rejects when S2S is disabled', () => {
    const disabled = new ServiceClientCredentialsService({
      s2sEnabled: false,
      s2sClients: settings.s2sClients,
    } as AuthSettings);

    expect(disabled.authenticate(CLIENT_ID, CLIENT_SECRET)).toBeNull();
  });

  it('exposes a generic invalid-credentials message', () => {
    expect(service.invalidCredentialsMessage()).toBe(
      'Invalid client credentials',
    );
  });
});

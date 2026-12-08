import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthSettings } from './auth-settings.js';
import type { AuthService } from './auth.service.js';
import { InternalController } from './internal.controller.js';
import type { ServiceClientCredentialsService } from './service-client-credentials.service.js';
import {
  ADMINS_READ_PERMISSION,
  NOTIFICATION_SERVICE_ID,
} from './service-auth.constants.js';
import type { ServiceTokenRateLimiter } from './service-token-rate-limiter.js';
import type { ServiceTokenService } from './service-token.service.js';

describe('InternalController', () => {
  const settings = { s2sEnabled: true } as AuthSettings;
  const clients = {
    authenticate: vi.fn(),
    invalidCredentialsMessage: () => 'Invalid client credentials',
  };
  const serviceTokens = {
    issue: vi.fn(),
  };
  const tokenRateLimiter = {
    assertAllowed: vi.fn(),
  };
  const authService = {
    listAdminDirectory: vi.fn(),
  };

  const controller = new InternalController(
    settings,
    clients as unknown as ServiceClientCredentialsService,
    serviceTokens as unknown as ServiceTokenService,
    tokenRateLimiter as unknown as ServiceTokenRateLimiter,
    authService as unknown as AuthService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    settings.s2sEnabled = true;
  });

  it('issues a Bearer service token for valid client credentials', async () => {
    clients.authenticate.mockReturnValue({
      serviceId: NOTIFICATION_SERVICE_ID,
      clientId: 'client-1',
      clientSecretHash: 'abc',
      permissions: [ADMINS_READ_PERMISSION],
    });
    serviceTokens.issue.mockResolvedValue({
      token: 'service.jwt.token',
      expiresIn: 300,
    });

    await expect(
      controller.issueServiceToken(
        {
          grant_type: 'client_credentials',
          client_id: 'client-1',
          client_secret: 'secret',
        },
        { ip: '127.0.0.1' },
      ),
    ).resolves.toEqual({
      access_token: 'service.jwt.token',
      token_type: 'Bearer',
      expires_in: 300,
    });

    expect(tokenRateLimiter.assertAllowed).toHaveBeenCalledWith('127.0.0.1');
    expect(serviceTokens.issue).toHaveBeenCalledWith(
      NOTIFICATION_SERVICE_ID,
      'client-1',
      [ADMINS_READ_PERMISSION],
    );
  });

  it('rejects invalid client credentials with a generic error', async () => {
    clients.authenticate.mockReturnValue(null);

    await expect(
      controller.issueServiceToken(
        {
          grant_type: 'client_credentials',
          client_id: 'unknown',
          client_secret: 'secret',
        },
        { ip: '127.0.0.1' },
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects unknown client ids the same way as invalid secrets', async () => {
    clients.authenticate.mockReturnValue(null);

    await expect(
      controller.issueServiceToken(
        {
          grant_type: 'client_credentials',
          client_id: 'not-registered',
          client_secret: 'anything',
        },
        {},
      ),
    ).rejects.toMatchObject({
      message: 'Invalid client credentials',
    });
  });

  it('returns 503 when S2S is not configured', async () => {
    settings.s2sEnabled = false;

    await expect(
      controller.issueServiceToken(
        {
          grant_type: 'client_credentials',
          client_id: 'client-1',
          client_secret: 'secret',
        },
        {},
      ),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('lists only id and email from the admin directory', async () => {
    authService.listAdminDirectory.mockResolvedValue([
      { id: 'admin-1', email: 'admin@example.com' },
    ]);

    await expect(controller.listAdmins()).resolves.toEqual([
      { id: 'admin-1', email: 'admin@example.com' },
    ]);
  });
});

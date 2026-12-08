import { createServer, type Server } from 'node:http';

import { AdminDirectoryClient } from './admin-directory.client.js';
import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
} from './service-auth.errors.js';
import { ServiceAuthClient } from './service-auth.client.js';
import type { ServiceTokenSettings } from './service-token.settings.js';

const ADMIN_ID = '0192f5a0-0000-7000-8000-0000000000aa';

describe('AdminDirectoryClient', () => {
  let server: Server;
  let baseUrl: string;
  let authCalls: number;
  let adminCalls: number;
  let adminStatuses: number[];
  let adminPayload: unknown;
  let lastAuthHeader: string | undefined;

  const settings = {
    enabled: true,
    authServiceUrl: '',
    authServiceTimeoutMs: 2000,
    clientId: 'notification-client',
    clientSecret: 'super-secret-value',
  } as ServiceTokenSettings;

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        void Buffer.concat(chunks);
        if (req.url === '/internal/oauth/token') {
          authCalls += 1;
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              access_token: `tok-${authCalls}`,
              token_type: 'Bearer',
              expires_in: 300,
            }),
          );
          return;
        }

        if (req.url === '/internal/admins') {
          adminCalls += 1;
          lastAuthHeader = req.headers.authorization;
          const status = adminStatuses.shift() ?? 200;
          res.statusCode = status;
          res.setHeader('content-type', 'application/json');
          if (status === 200) {
            res.end(JSON.stringify(adminPayload));
          } else {
            res.end(JSON.stringify({ message: 'error' }));
          }
          return;
        }

        res.statusCode = 404;
        res.end();
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address();
    if (address === null || typeof address === 'string') {
      throw new Error('Failed to bind test server');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
    settings.authServiceUrl = baseUrl;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  beforeEach(() => {
    authCalls = 0;
    adminCalls = 0;
    adminStatuses = [200];
    adminPayload = [{ id: ADMIN_ID, email: 'admin@example.com' }];
    lastAuthHeader = undefined;
  });

  it('lists admins with a service Bearer token', async () => {
    const serviceAuth = new ServiceAuthClient(settings);
    const client = new AdminDirectoryClient(settings, serviceAuth);

    await expect(client.listAdmins()).resolves.toEqual([
      { id: ADMIN_ID, email: 'admin@example.com' },
    ]);
    expect(lastAuthHeader).toBe('Bearer tok-1');
    expect(adminCalls).toBe(1);
  });

  it('refreshes the token and retries once on 401', async () => {
    adminStatuses = [401, 200];
    const serviceAuth = new ServiceAuthClient(settings);
    const client = new AdminDirectoryClient(settings, serviceAuth);

    await expect(client.listAdmins()).resolves.toEqual([
      { id: ADMIN_ID, email: 'admin@example.com' },
    ]);
    expect(authCalls).toBe(2);
    expect(adminCalls).toBe(2);
    expect(lastAuthHeader).toBe('Bearer tok-2');
  });

  it('treats 403 as a configuration/authorization error', async () => {
    adminStatuses = [403];
    const serviceAuth = new ServiceAuthClient(settings);
    const client = new AdminDirectoryClient(settings, serviceAuth);

    await expect(client.listAdmins()).rejects.toBeInstanceOf(
      ServiceAuthConfigurationError,
    );
  });

  it('treats 5xx as a transient failure', async () => {
    adminStatuses = [503];
    const serviceAuth = new ServiceAuthClient(settings);
    const client = new AdminDirectoryClient(settings, serviceAuth);

    await expect(client.listAdmins()).rejects.toBeInstanceOf(
      ServiceAuthTransientError,
    );
  });

  it('rejects invalid response shapes', async () => {
    adminPayload = [
      { id: ADMIN_ID, email: 'admin@example.com', role: 'ADMIN' },
    ];
    const serviceAuth = new ServiceAuthClient(settings);
    const client = new AdminDirectoryClient(settings, serviceAuth);

    await expect(client.listAdmins()).rejects.toBeInstanceOf(
      ServiceAuthConfigurationError,
    );
  });
});

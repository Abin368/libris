import { createServer, type IncomingMessage, type Server } from 'node:http';

import {
  ServiceAuthConfigurationError,
  ServiceAuthTransientError,
} from './service-auth.errors.js';
import { ServiceAuthClient } from './service-auth.client.js';
import type { ServiceTokenSettings } from './service-token.settings.js';

describe('ServiceAuthClient', () => {
  let server: Server;
  let baseUrl: string;
  let requestCount: number;
  let responseDelayMs: number;
  let handler: (
    req: IncomingMessage,
    body: string,
  ) => { status: number; body: unknown };

  const settings = {
    enabled: true,
    authServiceUrl: '',
    authServiceTimeoutMs: 2000,
    clientId: 'notification-client',
    clientSecret: 'super-secret-value',
  } as ServiceTokenSettings;

  beforeAll(async () => {
    requestCount = 0;
    responseDelayMs = 0;
    handler = () => ({
      status: 200,
      body: {
        access_token: 'tok-1',
        token_type: 'Bearer',
        expires_in: 300,
      },
    });

    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        requestCount += 1;
        const body = Buffer.concat(chunks).toString('utf8');
        const result = handler(req, body);
        const respond = () => {
          res.statusCode = result.status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(result.body));
        };
        if (responseDelayMs > 0) {
          setTimeout(respond, responseDelayMs);
        } else {
          respond();
        }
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
    requestCount = 0;
    responseDelayMs = 0;
    handler = () => ({
      status: 200,
      body: {
        // requestCount is incremented before the handler runs.
        access_token: `tok-${requestCount}`,
        token_type: 'Bearer',
        expires_in: 300,
      },
    });
  });

  it('fetches and caches a service token', async () => {
    const client = new ServiceAuthClient(settings);

    const first = await client.getAccessToken();
    const second = await client.getAccessToken();

    expect(first).toBe('tok-1');
    expect(second).toBe('tok-1');
    expect(requestCount).toBe(1);
  });

  it('coalesces concurrent token requests into one upstream call', async () => {
    responseDelayMs = 50;
    const client = new ServiceAuthClient(settings);

    const [a, b] = await Promise.all([
      client.getAccessToken(),
      client.getAccessToken(),
    ]);

    expect(a).toBe(b);
    expect(requestCount).toBe(1);
  });

  it('refreshes before expiry when remaining lifetime is under the skew window', async () => {
    handler = () => ({
      status: 200,
      body: {
        access_token: `tok-${requestCount}`,
        token_type: 'Bearer',
        // 40s < 45s skew => refreshAtMs === now, so the next call refreshes.
        expires_in: 40,
      },
    });
    const client = new ServiceAuthClient(settings);

    const first = await client.getAccessToken();
    const second = await client.getAccessToken();

    expect(first).toBe('tok-1');
    expect(second).toBe('tok-2');
    expect(requestCount).toBe(2);
  });

  it('refreshes after invalidate()', async () => {
    const client = new ServiceAuthClient(settings);
    await client.getAccessToken();
    client.invalidate();
    const next = await client.getAccessToken();

    expect(next).toBe('tok-2');
    expect(requestCount).toBe(2);
  });

  it('treats 401 as a configuration error', async () => {
    handler = () => ({ status: 401, body: { message: 'nope' } });
    const client = new ServiceAuthClient(settings);

    await expect(client.getAccessToken()).rejects.toBeInstanceOf(
      ServiceAuthConfigurationError,
    );
  });

  it('treats 5xx as a transient error', async () => {
    handler = () => ({ status: 503, body: { message: 'down' } });
    const client = new ServiceAuthClient(settings);

    await expect(client.getAccessToken()).rejects.toBeInstanceOf(
      ServiceAuthTransientError,
    );
  });

  it('sends client credentials to /internal/oauth/token only', async () => {
    let seenPath = '';
    let seenBody = '';
    handler = (req, body) => {
      seenPath = req.url ?? '';
      seenBody = body;
      return {
        status: 200,
        body: {
          access_token: 'tok',
          token_type: 'Bearer',
          expires_in: 300,
        },
      };
    };
    const client = new ServiceAuthClient(settings);
    await client.getAccessToken();

    expect(seenPath).toBe('/internal/oauth/token');
    expect(JSON.parse(seenBody)).toEqual({
      grant_type: 'client_credentials',
      client_id: 'notification-client',
      client_secret: 'super-secret-value',
    });
  });
});

import {
  createServer,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export type UpstreamHandler = (
  request: RecordedRequest,
  response: ServerResponse,
) => void;

/**
 * A local HTTP server standing in for the auth-service, so proxy tests need
 * neither the real service nor PostgreSQL. It records every request it gets.
 */
export class MockUpstream {
  readonly requests: RecordedRequest[] = [];
  private handler: UpstreamHandler = (_request, response) => {
    response.statusCode = 200;
    response.end();
  };
  private readonly server: Server = createServer((req, res) => {
    void this.record(req).then((recorded) => {
      this.requests.push(recorded);
      this.handler(recorded, res);
    });
  });

  get baseUrl(): string {
    const { port } = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  respondWith(handler: UpstreamHandler): void {
    this.handler = handler;
  }

  reset(): void {
    this.requests.length = 0;
  }

  start(): Promise<void> {
    return new Promise((resolve) => {
      this.server.listen(0, '127.0.0.1', resolve);
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => resolve());
      // Drops connections held open by tests that never answer.
      this.server.closeAllConnections();
    });
  }

  private async record(req: IncomingMessage): Promise<RecordedRequest> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }
    return {
      method: req.method ?? '',
      url: req.url ?? '',
      headers: req.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    };
  }
}

/** A base URL on which nothing is listening, for "service is down" tests. */
export async function unusedBaseUrl(): Promise<string> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return `http://127.0.0.1:${port}`;
}

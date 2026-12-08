/**
 * The caller as established by a verified service JWT. Deliberately minimal:
 * only what the token proves, never anything from body or headers.
 */
export interface AuthenticatedService {
  /** Registered service identity (`sub`). */
  readonly id: string;
  /** Configured client id from the token. */
  readonly clientId: string;
  /** Server-assigned permissions from the token. */
  readonly permissions: readonly string[];
}

/**
 * Subset of the HTTP request used by ServiceTokenGuard. Kept Fastify-free for
 * unit testing.
 */
export interface AuthenticatedServiceRequest {
  headers: { authorization?: string | string[] };
  /** Set by `ServiceTokenGuard` after the service token has been verified. */
  service?: AuthenticatedService;
}

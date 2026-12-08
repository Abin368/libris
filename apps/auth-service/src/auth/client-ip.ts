/**
 * Best-effort client IP from a Fastify-like request. Auth-service is typically
 * reached only via the API Gateway; gateway rate limits are the primary control
 * for public user endpoints. IP is hashed before persistence and never logged
 * in plaintext.
 *
 * Prefer `readTrustedClientIp` for S2S token throttling: it never reads raw
 * `X-Forwarded-For` headers.
 */
export function readClientIp(request: {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
}): string | undefined {
  const forwarded = request.headers?.['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  if (Array.isArray(forwarded) && forwarded[0]) {
    const first = forwarded[0].split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return readTrustedClientIp(request);
}

/**
 * Client IP for defence-in-depth rate limiting when raw forwarded headers must
 * not be trusted.
 *
 * Uses the framework request IP (`request.ip`) when present. In Nest/Fastify
 * that value is the direct socket address unless the adapter has
 * `trustProxy` enabled for a trusted reverse proxy. Application code never
 * parses `X-Forwarded-For` here, so spoofed forwarded headers cannot evade
 * the S2S token rate limiter unless the process is deliberately configured to
 * trust a proxy.
 */
export function readTrustedClientIp(request: {
  ip?: string;
  socket?: { remoteAddress?: string };
}): string | undefined {
  if (typeof request.ip === 'string' && request.ip.length > 0) {
    return request.ip;
  }
  return request.socket?.remoteAddress;
}

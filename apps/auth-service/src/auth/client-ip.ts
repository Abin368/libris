/**
 * Best-effort client IP from a Fastify-like request. Auth-service is typically
 * reached only via the API Gateway; gateway rate limits are the primary control.
 * IP is hashed before persistence and never logged in plaintext.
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
  return request.ip ?? request.socket?.remoteAddress;
}

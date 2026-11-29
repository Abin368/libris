import {
  ClientIpResolver,
  UNKNOWN_CLIENT,
  type ClientIpRequest,
} from './client-ip.resolver.js';
import type { RateLimitSettings } from './rate-limit.settings.js';

describe('ClientIpResolver', () => {
  const resolverTrusting = (...trustedProxies: string[]) =>
    new ClientIpResolver({ trustedProxies } as unknown as RateLimitSettings);

  const request = (
    peer: string | undefined,
    headers: Record<string, string | string[]> = {},
  ): ClientIpRequest => ({
    headers,
    raw: { socket: { remoteAddress: peer } },
  });

  describe('without trusted proxies (default)', () => {
    const resolver = resolverTrusting();

    it('uses the TCP peer address', () => {
      expect(resolver.resolve(request('203.0.113.7'))).toBe('203.0.113.7');
    });

    it('ignores X-Forwarded-For and X-Real-IP completely', () => {
      const spoofed = request('203.0.113.7', {
        'x-forwarded-for': '198.51.100.1',
        'x-real-ip': '198.51.100.2',
        forwarded: 'for=198.51.100.3',
      });

      expect(resolver.resolve(spoofed)).toBe('203.0.113.7');
    });

    it('treats an IPv4-mapped IPv6 peer as the IPv4 address', () => {
      expect(resolver.resolve(request('::ffff:203.0.113.7'))).toBe(
        '203.0.113.7',
      );
    });

    it('falls back to one shared bucket when the peer is unknown or invalid', () => {
      expect(resolver.resolve(request(undefined))).toBe(UNKNOWN_CLIENT);
      expect(resolver.resolve(request('not-an-ip'))).toBe(UNKNOWN_CLIENT);
      expect(resolver.resolve({ headers: {} })).toBe(UNKNOWN_CLIENT);
    });
  });

  describe('with trusted proxies', () => {
    const resolver = resolverTrusting('10.0.0.5', '10.0.1.0/24');

    it('ignores forwarding headers from a peer that is not a trusted proxy', () => {
      const request_ = request('203.0.113.7', {
        'x-forwarded-for': '198.51.100.1',
      });

      expect(resolver.resolve(request_)).toBe('203.0.113.7');
    });

    it('uses the address the trusted proxy appended', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '198.51.100.1',
      });

      expect(resolver.resolve(request_)).toBe('198.51.100.1');
    });

    it('ignores client-supplied entries to the left of the real client', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '1.1.1.1, 2.2.2.2, 198.51.100.1',
      });

      expect(resolver.resolve(request_)).toBe('198.51.100.1');
    });

    it('skips several trusted hops, stopping at the first untrusted address', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '9.9.9.9, 198.51.100.1, 10.0.1.20',
      });

      expect(resolver.resolve(request_)).toBe('198.51.100.1');
    });

    it('uses the proxy itself when no header was sent', () => {
      expect(resolver.resolve(request('10.0.0.5'))).toBe('10.0.0.5');
    });

    it('uses the leftmost address when every hop is trusted', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '10.0.1.9, 10.0.1.10',
      });

      expect(resolver.resolve(request_)).toBe('10.0.1.9');
    });

    it('does not let a malformed entry escape the limit', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '198.51.100.1, garbage',
      });

      // Cannot be attributed, so it is limited with the proxy's own traffic.
      expect(resolver.resolve(request_)).toBe('10.0.0.5');
    });

    it('never reads X-Real-IP, even from a trusted proxy', () => {
      const request_ = request('10.0.0.5', { 'x-real-ip': '198.51.100.9' });

      expect(resolver.resolve(request_)).toBe('10.0.0.5');
    });

    it('reads a header that arrived as several values', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': ['1.1.1.1', '198.51.100.1'],
      });

      expect(resolver.resolve(request_)).toBe('198.51.100.1');
    });

    it('recognises a trusted IPv4 proxy connecting over IPv4-mapped IPv6', () => {
      const request_ = request('::ffff:10.0.0.5', {
        'x-forwarded-for': '198.51.100.1',
      });

      expect(resolver.resolve(request_)).toBe('198.51.100.1');
    });

    it('supports IPv6 clients behind the proxy', () => {
      const request_ = request('10.0.0.5', {
        'x-forwarded-for': '2001:DB8::1',
      });

      expect(resolver.resolve(request_)).toBe('2001:db8::1');
    });
  });
});

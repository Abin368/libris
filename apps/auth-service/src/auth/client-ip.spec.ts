import { readClientIp, readTrustedClientIp } from './client-ip.js';

describe('client IP helpers', () => {
  it('readTrustedClientIp uses framework request.ip and ignores X-Forwarded-For', () => {
    expect(
      readTrustedClientIp({
        ip: '10.0.0.5',
        socket: { remoteAddress: '127.0.0.1' },
      }),
    ).toBe('10.0.0.5');

    const withSpoofedHeader = {
      headers: { 'x-forwarded-for': '203.0.113.9' },
      socket: { remoteAddress: '127.0.0.1' },
    };
    expect(readTrustedClientIp(withSpoofedHeader)).toBe('127.0.0.1');
  });

  it('readTrustedClientIp falls back to the socket address', () => {
    expect(
      readTrustedClientIp({
        socket: { remoteAddress: '192.168.1.10' },
      }),
    ).toBe('192.168.1.10');
  });

  it('readClientIp still prefers X-Forwarded-For for legacy user-path helpers', () => {
    expect(
      readClientIp({
        ip: '10.0.0.5',
        headers: { 'x-forwarded-for': '203.0.113.9, 10.0.0.1' },
      }),
    ).toBe('203.0.113.9');
  });
});

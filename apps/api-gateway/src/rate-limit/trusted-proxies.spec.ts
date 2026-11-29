import {
  createTrustedProxyList,
  parseTrustedProxies,
} from './trusted-proxies.js';

describe('parseTrustedProxies', () => {
  it('returns no entries for an empty or blank value', () => {
    expect(parseTrustedProxies('')).toEqual([]);
    expect(parseTrustedProxies('  ,  ')).toEqual([]);
  });

  it('accepts IPv4, IPv6 and CIDR entries and trims whitespace', () => {
    expect(
      parseTrustedProxies(' 10.0.0.5 , 172.16.0.0/12,::1, fd00::/8 '),
    ).toEqual(['10.0.0.5', '172.16.0.0/12', '::1', 'fd00::/8']);
  });

  it.each([
    '*',
    'true',
    '1',
    '2',
    'loopback',
    'uniquelocal',
    '0.0.0.0/0',
    '::/0',
    '10.0.0.0/33',
    'fd00::/129',
    '10.0.0.0/abc',
    '10.0.0.0/8/8',
    'example.com',
    '10.0.0',
    'fe80::1%eth0',
    '10.0.0.5,*',
  ])('rejects %s so trust cannot be widened by accident', (value) => {
    expect(() => parseTrustedProxies(value)).toThrow();
  });
});

describe('createTrustedProxyList', () => {
  const list = createTrustedProxyList(['10.0.0.5', '172.16.0.0/12', '::1']);

  it('matches listed addresses and ranges only', () => {
    expect(list.check('10.0.0.5', 'ipv4')).toBe(true);
    expect(list.check('172.31.255.1', 'ipv4')).toBe(true);
    expect(list.check('::1', 'ipv6')).toBe(true);
    expect(list.check('10.0.0.6', 'ipv4')).toBe(false);
    expect(list.check('172.32.0.1', 'ipv4')).toBe(false);
    expect(list.check('8.8.8.8', 'ipv4')).toBe(false);
  });

  it('trusts nothing when empty', () => {
    expect(createTrustedProxyList([]).check('127.0.0.1', 'ipv4')).toBe(false);
  });
});

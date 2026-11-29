import { BlockList, isIP } from 'node:net';

/**
 * Parses the `TRUSTED_PROXIES` setting: a comma-separated list of proxy IP
 * addresses or CIDR ranges, e.g. `10.0.0.5,172.16.0.0/12,::1`.
 *
 * Only literal addresses are accepted. Wildcards, hop counts, Fastify's
 * `loopback`-style keywords and `/0` ranges are rejected on purpose, so
 * "trust everyone" cannot be configured by accident.
 *
 * @throws Error naming the first invalid entry.
 */
export function parseTrustedProxies(raw: string): string[] {
  const entries = raw
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');

  for (const entry of entries) {
    if (!isValidProxyEntry(entry)) {
      throw new Error(
        `"${entry}" is not an IP address or CIDR range with a prefix of at least 1`,
      );
    }
  }
  return entries;
}

/** Builds a matcher for already-validated entries from `parseTrustedProxies`. */
export function createTrustedProxyList(entries: readonly string[]): BlockList {
  const list = new BlockList();
  for (const entry of entries) {
    const [address, prefix] = entry.split('/');
    const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (prefix === undefined) {
      list.addAddress(address, family);
    } else {
      list.addSubnet(address, Number(prefix), family);
    }
  }
  return list;
}

function isValidProxyEntry(entry: string): boolean {
  const [address, prefix, ...rest] = entry.split('/');
  const family = isIP(address);
  if (family === 0 || rest.length > 0 || address.includes('%')) {
    return false;
  }
  if (prefix === undefined) {
    return true;
  }
  if (!/^\d{1,3}$/.test(prefix)) {
    return false;
  }
  return Number(prefix) >= 1 && Number(prefix) <= (family === 4 ? 32 : 128);
}

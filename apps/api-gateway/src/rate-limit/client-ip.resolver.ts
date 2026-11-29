import type { IncomingHttpHeaders } from 'node:http';
import { type BlockList, isIP } from 'node:net';

import { Inject, Injectable } from '@nestjs/common';

import { RateLimitSettings } from './rate-limit.settings.js';
import { createTrustedProxyList } from './trusted-proxies.js';

/** The part of Fastify's request the resolver reads. */
export interface ClientIpRequest {
  headers: IncomingHttpHeaders;
  raw?: { socket?: { remoteAddress?: string } };
}

/** Shared bucket for requests whose peer address cannot be determined. */
export const UNKNOWN_CLIENT = 'unknown';

/**
 * Decides which address a request is attributed to.
 *
 * The TCP peer is the only address a client cannot forge. `X-Forwarded-For`
 * is read only when that peer is itself a configured trusted proxy, and even
 * then only the part appended by trusted proxies is believed: the header is
 * walked from the right and the first address that is not a trusted proxy is
 * the client. Whatever the client put to the left of that is ignored.
 * `X-Real-IP` is never used.
 */
@Injectable()
export class ClientIpResolver {
  private readonly trusted: BlockList;
  private readonly hasTrustedProxies: boolean;

  constructor(@Inject(RateLimitSettings) settings: RateLimitSettings) {
    this.trusted = createTrustedProxyList(settings.trustedProxies);
    this.hasTrustedProxies = settings.trustedProxies.length > 0;
  }

  resolve(request: ClientIpRequest): string {
    const peer = canonicalAddress(request.raw?.socket?.remoteAddress);
    if (peer === undefined) {
      return UNKNOWN_CLIENT;
    }
    if (!this.isTrustedProxy(peer)) {
      return peer;
    }

    // Left-to-right as the proxies appended them; walk right-to-left.
    const hops = forwardedFor(request.headers['x-forwarded-for']);
    let client = peer;
    for (let i = hops.length - 1; i >= 0; i--) {
      const hop = canonicalAddress(hops[i]);
      if (hop === undefined) {
        // A malformed entry cannot be attributed. Stay on the last trusted
        // hop so the request is limited with that proxy's traffic rather
        // than escaping the limit.
        break;
      }
      client = hop;
      if (!this.isTrustedProxy(hop)) {
        break;
      }
    }
    return client;
  }

  private isTrustedProxy(address: string): boolean {
    return (
      this.hasTrustedProxies &&
      this.trusted.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')
    );
  }
}

function forwardedFor(header: string | string[] | undefined): string[] {
  if (header === undefined) {
    return [];
  }
  return (Array.isArray(header) ? header : [header])
    .flatMap((value) => value.split(','))
    .map((entry) => entry.trim())
    .filter((entry) => entry !== '');
}

/** Valid IP in a canonical form (IPv4-mapped IPv6 becomes plain IPv4). */
function canonicalAddress(address: string | undefined): string | undefined {
  if (address === undefined || address.includes('%') || isIP(address) === 0) {
    return undefined;
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped !== null && isIP(mapped[1]) === 4) {
    return mapped[1];
  }
  return address.toLowerCase();
}

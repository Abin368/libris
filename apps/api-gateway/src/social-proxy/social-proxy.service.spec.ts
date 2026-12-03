import {
  BadGatewayException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SocialProxyService } from './social-proxy.service.js';
import type { SocialProxySettings } from './social-proxy.settings.js';

describe('SocialProxyService', () => {
  const settings = {
    baseUrl: 'http://social.test',
    timeoutMs: 1000,
  } as SocialProxySettings;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards authorization and query, and returns upstream status/body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const service = new SocialProxyService(settings);
    const result = await service.forward({
      method: 'GET',
      path: '/social/feed',
      query: 'limit=20',
      headers: {
        authorization: 'Bearer token',
        cookie: 'refresh_token=secret',
        'x-user-id': 'should-be-dropped',
      },
    });

    expect(result.status).toBe(200);
    expect(JSON.parse(result.body.toString())).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://social.test/social/feed?limit=20',
      expect.objectContaining({
        method: 'GET',
        headers: expect.any(Headers),
      }),
    );
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer token');
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('x-user-id')).toBeNull();
  });

  it('maps timeout and network failures', async () => {
    const service = new SocialProxyService(settings);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'TimeoutError' }),
      ),
    );
    await expect(
      service.forward({
        method: 'GET',
        path: '/social/feed',
        query: '',
        headers: {},
      }),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(
      service.forward({
        method: 'POST',
        path: '/social/follow/11111111-1111-7111-8111-111111111111',
        query: '',
        headers: {},
        body: Buffer.from('{}'),
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
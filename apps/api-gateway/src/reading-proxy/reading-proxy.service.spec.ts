import {
  BadGatewayException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ReadingProxyService } from './reading-proxy.service.js';
import type { ReadingProxySettings } from './reading-proxy.settings.js';

describe('ReadingProxyService', () => {
  const settings = {
    baseUrl: 'http://reading.test',
    timeoutMs: 1000,
  } as ReadingProxySettings;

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

    const service = new ReadingProxyService(settings);
    const result = await service.forward({
      method: 'GET',
      path: '/library',
      query: 'limit=10&offset=0',
      headers: {
        authorization: 'Bearer token',
        cookie: 'refresh_token=secret',
        'x-user-id': 'should-be-dropped',
      },
    });

    expect(result.status).toBe(200);
    expect(JSON.parse(result.body.toString())).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://reading.test/library?limit=10&offset=0',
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
    const service = new ReadingProxyService(settings);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'TimeoutError' }),
      ),
    );
    await expect(
      service.forward({
        method: 'GET',
        path: '/library',
        query: '',
        headers: {},
      }),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(
      service.forward({
        method: 'POST',
        path: '/library',
        query: '',
        headers: {},
        body: Buffer.from('{}'),
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});

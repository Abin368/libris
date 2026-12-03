import {
  BadGatewayException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NotificationProxyService } from './notification-proxy.service.js';
import type { NotificationProxySettings } from './notification-proxy.settings.js';

describe('NotificationProxyService', () => {
  const settings = {
    baseUrl: 'http://notification.test',
    timeoutMs: 1000,
  } as NotificationProxySettings;

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards authorization and query, and returns upstream status/body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const service = new NotificationProxyService(settings);
    const result = await service.forward({
      method: 'GET',
      path: '/notifications',
      query: 'unreadOnly=true',
      headers: {
        authorization: 'Bearer token',
        cookie: 'refresh_token=secret',
        'x-user-id': 'should-be-dropped',
      },
    });

    expect(result.status).toBe(200);
    expect(JSON.parse(result.body.toString())).toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://notification.test/notifications?unreadOnly=true',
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
    const service = new NotificationProxyService(settings);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(
        Object.assign(new Error('aborted'), { name: 'TimeoutError' }),
      ),
    );
    await expect(
      service.forward({
        method: 'GET',
        path: '/notifications/unread-count',
        query: '',
        headers: {},
      }),
    ).rejects.toBeInstanceOf(GatewayTimeoutException);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    await expect(
      service.forward({
        method: 'PATCH',
        path: '/notifications/read-all',
        query: '',
        headers: {},
        body: Buffer.from(''),
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});

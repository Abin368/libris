import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, bindAuthTokenAccessors } from '@/lib/api-client';

describe('api notifications', () => {
  beforeEach(() => {
    bindAuthTokenAccessors(
      () => 'access-token',
      () => undefined,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists notifications with filters', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await api.listNotifications({ limit: 10, offset: 5, unreadOnly: true });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/notifications?limit=10&offset=5&unreadOnly=true',
    );
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer access-token');
  });

  it('marks one, marks all, and deletes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 'n1', readAt: '2026-01-01T00:00:00.000Z' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ updated: 2 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await api.markNotificationRead('n1');
    await api.markAllNotificationsRead();
    await api.deleteNotification('n1');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/notifications/n1/read');
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/notifications/read-all');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/notifications/n1');
    expect(fetchMock.mock.calls[2][1].method).toBe('DELETE');
  });
});

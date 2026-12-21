import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, ApiError, bindAuthTokenAccessors } from '@/lib/api-client';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const page = { items: [], total: 0, limit: 20, offset: 0 };

describe('api friendship methods', () => {
  beforeEach(() => {
    bindAuthTokenAccessors(
      () => 'access-token',
      () => undefined,
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('searches readers through the gateway discovery route', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(page)));
    vi.stubGlobal('fetch', fetchMock);

    await api.searchReaders({ q: 'LB-7K3M9QX2', limit: 1 });
    await api.searchReaders({ q: 'ada lovelace', limit: 10, offset: 10 });

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/social/discovery/profiles?q=LB-7K3M9QX2&limit=1',
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/social/discovery/profiles?q=ada+lovelace&limit=10&offset=10',
    );
    const headers = fetchMock.mock.calls[0][1].headers as Headers;
    expect(headers.get('Authorization')).toBe('Bearer access-token');
  });

  it('sends a friend request by user id or Libris ID', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        json(
          {
            requestId: 'r1',
            status: 'PENDING',
            outcome: 'created',
            friendshipId: null,
            user: { id: 'u2', librisId: 'LB-7K3M9QX2', displayName: 'Ada', avatarUrl: null },
          },
          201,
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.sendFriendRequest({ userId: 'u2' });
    await api.sendFriendRequest({ librisId: 'LB-7K3M9QX2' });

    expect(result.outcome).toBe('created');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/social/friend-requests');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ userId: 'u2' });
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      librisId: 'LB-7K3M9QX2',
    });
  });

  it('maps request, friend and block actions to explicit routes', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal('fetch', fetchMock);

    await api.acceptFriendRequest('req/1');
    await api.rejectFriendRequest('req-2');
    await api.cancelFriendRequest('req-3');
    await api.unfriend('u4');
    await api.blockUser('u5');
    await api.unblockUser('u6');

    const calls = fetchMock.mock.calls.map(([url, init]) => [url, init.method]);
    expect(calls).toEqual([
      ['/api/social/friend-requests/req%2F1/accept', 'POST'],
      ['/api/social/friend-requests/req-2/reject', 'POST'],
      ['/api/social/friend-requests/req-3', 'DELETE'],
      ['/api/social/friends/u4', 'DELETE'],
      ['/api/social/blocks/u5', 'POST'],
      ['/api/social/blocks/u6', 'DELETE'],
    ]);
  });

  it('lists requests, friends and blocks with pagination', async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(json(page)));
    vi.stubGlobal('fetch', fetchMock);

    await api.listIncomingFriendRequests({ limit: 10, offset: 0 });
    await api.listOutgoingFriendRequests();
    await api.listFriends({ limit: 20, offset: 40 });
    await api.listBlocks({ limit: 20 });

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      '/api/social/friend-requests/incoming?limit=10&offset=0',
      '/api/social/friend-requests/outgoing',
      '/api/social/friends?limit=20&offset=40',
      '/api/social/blocks?limit=20',
    ]);
  });

  it('surfaces blocked / missing users as a 404 ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(json({ statusCode: 404, message: 'User not found' }, 404)),
    );

    const error = await api.sendFriendRequest({ userId: 'blocked' }).catch((err) => err);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
  });

  it('surfaces a stale request as a 409 ApiError', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          json({ statusCode: 409, message: 'Friend request is no longer pending' }, 409),
        ),
    );

    await expect(api.acceptFriendRequest('r1')).rejects.toMatchObject({
      status: 409,
      message: 'Friend request is no longer pending',
    });
  });
});

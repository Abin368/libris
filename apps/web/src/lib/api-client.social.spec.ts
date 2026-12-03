import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, bindAuthTokenAccessors } from '@/lib/api-client';

describe('api social methods', () => {
  beforeEach(() => {
    let token: string | null = 'access-token';
    bindAuthTokenAccessors(
      () => token,
      (next) => {
        token = next;
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads feed and user activities with pagination', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            limit: 10,
            offset: 0,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [],
            total: 0,
            limit: 5,
            offset: 5,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await api.listFeed({ limit: 10, offset: 0 });
    await api.listUserActivities('user-2', { limit: 5, offset: 5 });

    expect(fetchMock.mock.calls[0][0]).toBe('/api/social/feed?limit=10&offset=0');
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/social/users/user-2/activities?limit=5&offset=5',
    );
  });

  it('follows and unfollows users', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ followingId: 'user-9' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await api.followUser('user-9');
    await api.unfollowUser('user-9');

    expect(fetchMock.mock.calls[0][0]).toBe('/api/social/follow/user-9');
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/social/follow/user-9');
    expect(fetchMock.mock.calls[1][1].method).toBe('DELETE');
  });

  it('loads followers, following, profile and counts', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: [], total: 0, limit: 20, offset: 0 }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ following: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ followers: 1, following: 2 }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'user-1',
            displayName: 'Reader',
            bio: null,
            avatarUrl: null,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await api.listFollowers('user-1', { limit: 20 });
    await api.listFollowing('user-1');
    await api.myFollowing();
    await api.myFollowCounts();
    await api.getUserProfile('user-1');

    expect(fetchMock.mock.calls[0][0]).toBe(
      '/api/social/followers/user-1?limit=20',
    );
    expect(fetchMock.mock.calls[1][0]).toBe('/api/social/following/user-1');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/social/follow/me');
    expect(fetchMock.mock.calls[3][0]).toBe('/api/social/follow/me/counts');
    expect(fetchMock.mock.calls[4][0]).toBe('/api/users/user-1');
  });
});
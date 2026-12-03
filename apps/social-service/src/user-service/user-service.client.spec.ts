import { beforeEach, describe, expect, it, vi } from 'vitest';

import { UserServiceClient } from './user-service.client.js';
import { UserServiceError } from './user-service.errors.js';
import { UserServiceSettings } from './user-service.settings.js';

describe('UserServiceClient', () => {
  const settings = {
    baseUrl: 'http://user.test',
    timeoutMs: 5000,
  } as UserServiceSettings;

  let fetchFn: ReturnType<typeof vi.fn>;
  let client: UserServiceClient;

  beforeEach(() => {
    fetchFn = vi.fn();
    client = new UserServiceClient(settings, fetchFn);
  });

  it('parses GET /profiles/:id with null displayName', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    fetchFn.mockResolvedValue(
      new Response(
        JSON.stringify({
          id: userId,
          displayName: null,
          bio: null,
          avatarUrl: null,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const profile = await client.getProfile(userId, 'Bearer token');
    expect(profile).toEqual({
      id: userId,
      displayName: 'Libris reader',
      avatarUrl: null,
      bio: null,
    });
  });

  it('parses POST /profiles/batch { items } envelope', async () => {
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    fetchFn.mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              id: a,
              displayName: 'Ada',
              bio: null,
              avatarUrl: 'https://example.com/a.png',
            },
            {
              id: b,
              displayName: null,
              bio: 'hi',
              avatarUrl: null,
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    );

    const map = await client.getProfilesBatch([a, b], 'Bearer token');
    expect(map.get(a)).toMatchObject({
      id: a,
      displayName: 'Ada',
      avatarUrl: 'https://example.com/a.png',
    });
    expect(map.get(b)).toMatchObject({
      id: b,
      displayName: 'Libris reader',
      avatarUrl: null,
    });
  });

  it('maps 404 to NOT_FOUND', async () => {
    const userId = '11111111-1111-4111-8111-111111111111';
    fetchFn.mockResolvedValue(new Response(null, { status: 404 }));

    await expect(
      client.getProfile(userId, 'Bearer token'),
    ).rejects.toBeInstanceOf(UserServiceError);
    await expect(
      client.getProfile(userId, 'Bearer token'),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

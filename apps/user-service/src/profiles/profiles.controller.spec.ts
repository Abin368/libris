import { InternalServerErrorException } from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { IS_PUBLIC_KEY } from '../auth/public.decorator.js';
import { formatLibrisId } from './libris-id.js';
import { ProfilesController } from './profiles.controller.js';
import type { ProfileRecord, ProfilesService } from './profiles.service.js';

const USER: AuthenticatedUser = { id: '0192f5a0-0000-7000-8000-000000000001' };
const LIBRIS_SUFFIX = '01234567';

describe('ProfilesController', () => {
  const stored: ProfileRecord = {
    id: USER.id,
    librisId: LIBRIS_SUFFIX,
    displayName: 'Reader',
    bio: null,
    avatarUrl: 'https://example.com/a.png',
    preferredGenres: ['fantasy'],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
  };

  let service: {
    getOrCreate: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    getPublicById: ReturnType<typeof vi.fn>;
    getPublicByLibrisIdSuffix: ReturnType<typeof vi.fn>;
    getManyByIdsForViewer: ReturnType<typeof vi.fn>;
    searchPublic: ReturnType<typeof vi.fn>;
  };
  let controller: ProfilesController;

  beforeEach(() => {
    service = {
      getOrCreate: vi.fn().mockResolvedValue(stored),
      update: vi.fn().mockResolvedValue(stored),
      getPublicById: vi.fn().mockResolvedValue(stored),
      getPublicByLibrisIdSuffix: vi.fn().mockResolvedValue(stored),
      getManyByIdsForViewer: vi.fn().mockResolvedValue([stored]),
      searchPublic: vi.fn().mockResolvedValue({
        items: [stored],
        total: 1,
        limit: 20,
        offset: 0,
      }),
    };
    controller = new ProfilesController(service as unknown as ProfilesService);
  });

  describe('getMe', () => {
    it('returns me profile shape including preferredGenres and formatted librisId', async () => {
      const body = await controller.getMe(USER);

      expect(body).toStrictEqual({
        id: USER.id,
        librisId: formatLibrisId(LIBRIS_SUFFIX),
        displayName: 'Reader',
        bio: null,
        avatarUrl: 'https://example.com/a.png',
        preferredGenres: ['fantasy'],
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
    });
  });

  describe('getById', () => {
    it('returns public profile without preferredGenres', async () => {
      const body = await controller.getById(USER, USER.id);

      expect(body).toStrictEqual({
        id: USER.id,
        librisId: formatLibrisId(LIBRIS_SUFFIX),
        displayName: 'Reader',
        bio: null,
        avatarUrl: 'https://example.com/a.png',
      });
      expect(body).not.toHaveProperty('preferredGenres');
    });
  });

  describe('getByLibrisId', () => {
    it('loads by normalised suffix', async () => {
      await controller.getByLibrisId(USER, LIBRIS_SUFFIX);

      expect(service.getPublicByLibrisIdSuffix).toHaveBeenCalledExactlyOnceWith(
        USER.id,
        LIBRIS_SUFFIX,
      );
    });
  });

  describe('search', () => {
    it('returns public fields only', async () => {
      const body = await controller.search(USER, {
        q: 're',
        limit: 20,
        offset: 0,
      });
      expect(service.searchPublic).toHaveBeenCalledExactlyOnceWith(USER.id, {
        q: 're',
        limit: 20,
        offset: 0,
      });
      expect(body.items[0]).not.toHaveProperty('preferredGenres');
      expect(body.items[0].librisId).toBe(formatLibrisId(LIBRIS_SUFFIX));
    });
  });

  describe('batch', () => {
    it('returns public profiles only', async () => {
      const body = await controller.batch(USER, {
        ids: ['0192f5a0-0000-7000-8000-000000000002', USER.id],
      });

      expect(body.items[0]).not.toHaveProperty('preferredGenres');
      expect(body.items[0].librisId).toBe(formatLibrisId(LIBRIS_SUFFIX));
    });
  });

  describe('updateMe', () => {
    it('propagates service failures', async () => {
      service.update.mockRejectedValue(new InternalServerErrorException());

      await expect(
        controller.updateMe(USER, { bio: 'x' }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('route metadata', () => {
    const metadata = (key: string, handler: keyof ProfilesController) =>
      Reflect.getMetadata(
        key,
        ProfilesController.prototype[handler],
      ) as unknown;

    it.each([
      'getMe',
      'updateMe',
      'getById',
      'getByLibrisId',
      'batch',
      'search',
    ] as const)('%s is private (no-store) and not public', (handler) => {
      expect(metadata('__headers__', handler)).toEqual([
        { name: 'Cache-Control', value: 'no-store' },
      ]);
      expect(metadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    });
  });
});
import {
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { IS_PUBLIC_KEY } from '../auth/public.decorator.js';
import { ProfilesController } from './profiles.controller.js';
import type { ProfileRecord, ProfilesService } from './profiles.service.js';

const USER: AuthenticatedUser = { id: '0192f5a0-0000-7000-8000-000000000001' };

describe('ProfilesController', () => {
  // Includes an extra column to prove the response is mapped explicitly.
  const stored = {
    id: USER.id,
    displayName: 'Reader',
    bio: null,
    avatarUrl: 'https://example.com/a.png',
    preferredGenres: ['fantasy'],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    internalNote: 'must not leak',
  } as ProfileRecord;

  let service: {
    getOrCreate: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
    getById: ReturnType<typeof vi.fn>;
    getManyByIds: ReturnType<typeof vi.fn>;
  };
  let controller: ProfilesController;

  beforeEach(() => {
    service = {
      getOrCreate: vi.fn().mockResolvedValue(stored),
      update: vi.fn().mockResolvedValue(stored),
      getById: vi.fn().mockResolvedValue(stored),
      getManyByIds: vi.fn().mockResolvedValue([stored]),
    };
    controller = new ProfilesController(service as unknown as ProfilesService);
  });

  describe('getMe', () => {
    it('loads the profile of the authenticated user', async () => {
      await controller.getMe(USER);

      expect(service.getOrCreate).toHaveBeenCalledExactlyOnceWith(USER.id);
    });

    it('returns exactly the documented fields', async () => {
      const body = await controller.getMe(USER);

      expect(body).toStrictEqual({
        id: USER.id,
        displayName: 'Reader',
        bio: null,
        avatarUrl: 'https://example.com/a.png',
        preferredGenres: ['fantasy'],
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
      expect(body).not.toHaveProperty('internalNote');
    });

    it('propagates service failures', async () => {
      service.getOrCreate.mockRejectedValue(new InternalServerErrorException());

      await expect(controller.getMe(USER)).rejects.toBeInstanceOf(
        InternalServerErrorException,
      );
    });
  });

  describe('updateMe', () => {
    it('updates the profile of the authenticated user with the validated body', async () => {
      const dto = { displayName: 'New', bio: null };

      await controller.updateMe(USER, dto);

      expect(service.update).toHaveBeenCalledExactlyOnceWith(USER.id, dto);
    });

    it('always uses the identity from the authenticated user, never the body', async () => {
      const dto = { displayName: 'New', id: 'attacker-id' } as never;

      await controller.updateMe(USER, dto);

      expect(service.update.mock.calls[0][0]).toBe(USER.id);
    });

    it('returns exactly the documented fields', async () => {
      const body = await controller.updateMe(USER, { bio: null });

      expect(Object.keys(body).sort()).toEqual([
        'avatarUrl',
        'bio',
        'createdAt',
        'displayName',
        'id',
        'preferredGenres',
        'updatedAt',
      ]);
    });

    it('propagates service failures', async () => {
      service.update.mockRejectedValue(new InternalServerErrorException());

      await expect(
        controller.updateMe(USER, { bio: 'x' }),
      ).rejects.toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('getById', () => {
    it('loads the profile by user id without creating', async () => {
      const target = '0192f5a0-0000-7000-8000-000000000002';

      await controller.getById(target);

      expect(service.getById).toHaveBeenCalledExactlyOnceWith(target);
      expect(service.getOrCreate).not.toHaveBeenCalled();
    });

    it('returns exactly the documented fields', async () => {
      const body = await controller.getById(USER.id);

      expect(body).toStrictEqual({
        id: USER.id,
        displayName: 'Reader',
        bio: null,
        avatarUrl: 'https://example.com/a.png',
        preferredGenres: ['fantasy'],
        createdAt: stored.createdAt,
        updatedAt: stored.updatedAt,
      });
    });

    it('propagates NotFoundException', async () => {
      service.getById.mockRejectedValue(new NotFoundException());

      await expect(controller.getById(USER.id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('batch', () => {
    it('returns found profiles in batch order', async () => {
      const ids = [
        '0192f5a0-0000-7000-8000-000000000002',
        USER.id,
      ];

      const body = await controller.batch({ ids });

      expect(service.getManyByIds).toHaveBeenCalledExactlyOnceWith(ids);
      expect(body).toEqual({
        items: [
          {
            id: USER.id,
            displayName: 'Reader',
            bio: null,
            avatarUrl: 'https://example.com/a.png',
            preferredGenres: ['fantasy'],
            createdAt: stored.createdAt,
            updatedAt: stored.updatedAt,
          },
        ],
      });
    });
  });

  describe('route metadata', () => {
    const metadata = (key: string, handler: keyof ProfilesController) =>
      Reflect.getMetadata(
        key,
        ProfilesController.prototype[handler],
      ) as unknown;

    it.each(['getMe', 'updateMe', 'getById', 'batch'] as const)(
      '%s is private (no-store) and not public',
      (handler) => {
        expect(metadata('__headers__', handler)).toEqual([
          { name: 'Cache-Control', value: 'no-store' },
        ]);
        expect(metadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
        expect(
          Reflect.getMetadata(IS_PUBLIC_KEY, ProfilesController),
        ).toBeUndefined();
      },
    );
  });
});

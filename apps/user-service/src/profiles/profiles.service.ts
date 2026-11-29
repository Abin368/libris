import {
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import type { UpdateProfileDto } from './dto/update-profile.dto.js';

/** A stored profile, as read from the database. */
export interface ProfileRecord {
  id: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  createdAt: Date;
  updatedAt: Date;
}

// The only columns ever read from `user_profiles`.
const PROFILE_SELECT = {
  id: true,
  displayName: true,
  bio: true,
  avatarUrl: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Profile persistence. Every operation is keyed by the user ID passed in,
 * which callers must take from the verified access token, never from the
 * request. A profile row is created lazily because registration (Auth
 * Service) does not create one.
 */
@Injectable()
export class ProfilesService {
  private readonly logger = new Logger(ProfilesService.name);

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * Returns the user's profile, creating an empty one if none exists yet.
   *
   * A single `upsert` on the primary key (`INSERT ... ON CONFLICT`) makes this
   * safe against simultaneous first requests: exactly one row is created and
   * every caller gets it. The empty `update` leaves an existing row (and its
   * `updatedAt`) untouched.
   */
  async getOrCreate(userId: string): Promise<ProfileRecord> {
    try {
      return await this.prisma.userProfile.upsert({
        where: { id: userId },
        create: { id: userId },
        update: {},
        select: PROFILE_SELECT,
      });
    } catch (error) {
      this.fail('Loading the profile failed', error);
    }
  }

  /**
   * Applies a validated partial update, creating the profile if it does not
   * exist. Fields that are `undefined` are left as they are; `null` clears
   * `bio` and `avatarUrl`. Prisma maintains `updatedAt`.
   */
  async update(
    userId: string,
    changes: UpdateProfileDto,
  ): Promise<ProfileRecord> {
    const data = {
      ...(changes.displayName !== undefined && {
        displayName: changes.displayName,
      }),
      ...(changes.bio !== undefined && { bio: changes.bio }),
      ...(changes.avatarUrl !== undefined && { avatarUrl: changes.avatarUrl }),
    };

    try {
      return await this.prisma.userProfile.upsert({
        where: { id: userId },
        create: { id: userId, ...data },
        update: data,
        select: PROFILE_SELECT,
      });
    } catch (error) {
      this.fail('Updating the profile failed', error);
    }
  }

  /**
   * Logs only the error type (persistence errors can embed query details and
   * parameter values) and gives the client a generic 500.
   */
  private fail(message: string, error: unknown): never {
    this.logger.error(
      `${message} (${error instanceof Error ? error.name : 'unknown error'})`,
    );
    throw new InternalServerErrorException(message);
  }
}

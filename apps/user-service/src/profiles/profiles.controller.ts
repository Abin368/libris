import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type BatchProfilesDto,
  batchProfilesSchema,
} from './dto/batch-profiles.dto.js';
import {
  type LibrisIdParam,
  librisIdParamSchema,
} from './dto/libris-id-param.dto.js';
import {
  type MeProfileResponse,
  toMeProfileResponse,
} from './dto/me-profile-response.dto.js';
import {
  type UserIdParam,
  userIdParamSchema,
} from './dto/profile-params.dto.js';
import {
  type PublicProfileResponse,
  toPublicProfileResponse,
} from './dto/public-profile-response.dto.js';
import {
  type SearchProfilesQuery,
  type SearchProfilesResponse,
  searchProfilesQuerySchema,
} from './dto/search-profiles.dto.js';
import {
  type UpdateProfileDto,
  updateProfileSchema,
} from './dto/update-profile.dto.js';
import { ProfilesService } from './profiles.service.js';

/**
 * The authenticated user's own profile. Both routes are protected by the
 * global `AccessTokenGuard` (no `@Public()`), and the profile is always the
 * one identified by the token's subject: there is no ID in the path, query or
 * body. Responses are private, hence `no-store`.
 */
@Controller('profiles')
export class ProfilesController {
  constructor(
    @Inject(ProfilesService) private readonly profiles: ProfilesService,
  ) {}

  @Get('me')
  @Header('Cache-Control', 'no-store')
  async getMe(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MeProfileResponse> {
    return toMeProfileResponse(await this.profiles.getOrCreate(user.id));
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) dto: UpdateProfileDto,
  ): Promise<MeProfileResponse> {
    return toMeProfileResponse(await this.profiles.update(user.id, dto));
  }

  @Post('batch')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async batch(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: batchProfilesSchema }) dto: BatchProfilesDto,
  ): Promise<{ items: PublicProfileResponse[] }> {
    const records = await this.profiles.getManyByIdsForViewer(user.id, dto.ids);
    return { items: records.map(toPublicProfileResponse) };
  }

  @Get('search')
  @Header('Cache-Control', 'no-store')
  async search(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: searchProfilesQuerySchema }) query: SearchProfilesQuery,
  ): Promise<SearchProfilesResponse> {
    const result = await this.profiles.searchPublic(user.id, query);
    return {
      items: result.items.map(toPublicProfileResponse),
      total: result.total,
      limit: result.limit,
      offset: result.offset,
    };
  }

  @Get('by-libris-id/:librisId')
  @Header('Cache-Control', 'no-store')
  async getByLibrisId(
    @CurrentUser() user: AuthenticatedUser,
    @Param('librisId', { schema: librisIdParamSchema }) suffix: LibrisIdParam,
  ): Promise<PublicProfileResponse> {
    return toPublicProfileResponse(
      await this.profiles.getPublicByLibrisIdSuffix(user.id, suffix),
    );
  }

  @Get(':userId')
  @Header('Cache-Control', 'no-store')
  async getById(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) userId: UserIdParam,
  ): Promise<PublicProfileResponse> {
    return toPublicProfileResponse(
      await this.profiles.getPublicById(user.id, userId),
    );
  }
}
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
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type BatchProfilesDto,
  type BatchProfilesResponse,
  batchProfilesSchema,
} from './dto/batch-profiles.dto.js';
import {
  type UserIdParam,
  userIdParamSchema,
} from './dto/profile-params.dto.js';
import {
  type ProfileResponse,
  toProfileResponse,
} from './dto/profile-response.dto.js';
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
  ): Promise<ProfileResponse> {
    return toProfileResponse(await this.profiles.getOrCreate(user.id));
  }

  @Patch('me')
  @Header('Cache-Control', 'no-store')
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) dto: UpdateProfileDto,
  ): Promise<ProfileResponse> {
    return toProfileResponse(await this.profiles.update(user.id, dto));
  }

  @Post('batch')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async batch(
    @Body({ schema: batchProfilesSchema }) dto: BatchProfilesDto,
  ): Promise<BatchProfilesResponse> {
    const records = await this.profiles.getManyByIds(dto.ids);
    return { items: records.map(toProfileResponse) };
  }

  @Get(':userId')
  @Header('Cache-Control', 'no-store')
  async getById(
    @Param('userId', { schema: userIdParamSchema }) userId: UserIdParam,
  ): Promise<ProfileResponse> {
    return toProfileResponse(await this.profiles.getById(userId));
  }
}

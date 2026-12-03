import {
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Query,
  UnauthorizedException,
  Res,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { FollowService } from '../follow/follow.service.js';
import { ActivitiesService } from './activities.service.js';
import {
  paginationQuerySchema,
  userIdParamSchema,
  type PaginationQuery,
  type UserIdParam,
} from './dto/social-params.dto.js';
import type {
  FollowCountsDto,
  MyFollowingDto,
  PaginatedActivitiesDto,
  PaginatedFollowListDto,
} from './dto/social-response.dto.js';

@Controller('social')
export class SocialController {
  constructor(
    @Inject(FollowService) private readonly follows: FollowService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  @Post('follow/:userId')
  @Header('Cache-Control', 'no-store')
  async follow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) targetId: UserIdParam,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) reply: { status(code: number): unknown },
  ): Promise<{ followingId: string }> {
    const { created } = await this.follows.follow(
      user.id,
      targetId,
      requireBearer(authorization),
    );
    reply.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return { followingId: targetId };
  }

  @Delete('follow/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async unfollow(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) targetId: UserIdParam,
  ): Promise<void> {
    await this.follows.unfollow(user.id, targetId);
  }

  @Get('followers/:userId')
  @Header('Cache-Control', 'no-store')
  listFollowers(
    @Param('userId', { schema: userIdParamSchema }) userId: UserIdParam,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PaginatedFollowListDto> {
    return this.follows.listFollowers(
      userId,
      query,
      requireBearer(authorization),
    );
  }

  @Get('following/:userId')
  @Header('Cache-Control', 'no-store')
  listFollowing(
    @Param('userId', { schema: userIdParamSchema }) userId: UserIdParam,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PaginatedFollowListDto> {
    return this.follows.listFollowing(
      userId,
      query,
      requireBearer(authorization),
    );
  }

  @Get('follow/me')
  @Header('Cache-Control', 'no-store')
  myFollowing(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<MyFollowingDto> {
    return this.follows.myFollowing(user.id, requireBearer(authorization));
  }

  @Get('follow/me/counts')
  @Header('Cache-Control', 'no-store')
  myCounts(@CurrentUser() user: AuthenticatedUser): Promise<FollowCountsDto> {
    return this.follows.myCounts(user.id);
  }

  @Get('feed')
  @Header('Cache-Control', 'no-store')
  feed(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PaginatedActivitiesDto> {
    return this.activities.getFeed(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Get('users/:userId/activities')
  @Header('Cache-Control', 'no-store')
  userActivities(
    @Param('userId', { schema: userIdParamSchema }) userId: UserIdParam,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PaginatedActivitiesDto> {
    return this.activities.getUserActivities(
      userId,
      query,
      requireBearer(authorization),
    );
  }
}

function requireBearer(authorization: string | undefined): string {
  if (
    typeof authorization !== 'string' ||
    !authorization.toLowerCase().startsWith('bearer ')
  ) {
    throw new UnauthorizedException('Missing bearer token');
  }
  return authorization;
}
import {
  Body,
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
  Res,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  paginationQuerySchema,
  userIdParamSchema,
  type PaginationQuery,
  type UserIdParam,
} from '../social/dto/social-params.dto.js';
import {
  discoveryQuerySchema,
  requestIdParamSchema,
  sendFriendRequestSchema,
  type DiscoveryQuery,
  type RequestIdParam,
  type SendFriendRequestDto,
} from './dto/friendship.dto.js';
import { FriendshipService } from './friendship.service.js';

@Controller('social')
export class FriendshipController {
  constructor(
    @Inject(FriendshipService) private readonly friendships: FriendshipService,
  ) {}

  @Get('discovery/profiles')
  @Header('Cache-Control', 'no-store')
  search(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: discoveryQuerySchema }) query: DiscoveryQuery,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.searchDiscoverable(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Post('friend-requests')
  @Header('Cache-Control', 'no-store')
  async send(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: sendFriendRequestSchema }) dto: SendFriendRequestDto,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) reply: { status(code: number): unknown },
  ) {
    const result = await this.friendships.sendRequest(
      user.id,
      dto,
      requireBearer(authorization),
    );
    reply.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return result.body;
  }

  @Get('friend-requests/incoming')
  @Header('Cache-Control', 'no-store')
  incoming(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.listIncoming(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Get('friend-requests/outgoing')
  @Header('Cache-Control', 'no-store')
  outgoing(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.listOutgoing(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Post('friend-requests/:requestId/accept')
  @Header('Cache-Control', 'no-store')
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', { schema: requestIdParamSchema })
    requestId: RequestIdParam,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.accept(
      user.id,
      requestId,
      requireBearer(authorization),
    );
  }

  @Post('friend-requests/:requestId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async reject(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', { schema: requestIdParamSchema })
    requestId: RequestIdParam,
  ): Promise<void> {
    await this.friendships.reject(user.id, requestId);
  }

  @Delete('friend-requests/:requestId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('requestId', { schema: requestIdParamSchema })
    requestId: RequestIdParam,
  ): Promise<void> {
    await this.friendships.cancel(user.id, requestId);
  }

  @Get('friends')
  @Header('Cache-Control', 'no-store')
  friends(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.listFriends(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Delete('friends/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async unfriend(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) targetId: UserIdParam,
  ): Promise<void> {
    await this.friendships.unfriend(user.id, targetId);
  }

  @Get('blocks')
  @Header('Cache-Control', 'no-store')
  blocks(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: paginationQuerySchema }) query: PaginationQuery,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.friendships.listBlocks(
      user.id,
      query,
      requireBearer(authorization),
    );
  }

  @Post('blocks/:userId')
  @Header('Cache-Control', 'no-store')
  async block(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) targetId: UserIdParam,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) reply: { status(code: number): unknown },
  ) {
    const { created } = await this.friendships.block(
      user.id,
      targetId,
      requireBearer(authorization),
    );
    reply.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return { blockedId: targetId };
  }

  @Delete('blocks/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async unblock(
    @CurrentUser() user: AuthenticatedUser,
    @Param('userId', { schema: userIdParamSchema }) targetId: UserIdParam,
  ): Promise<void> {
    await this.friendships.unblock(user.id, targetId);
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

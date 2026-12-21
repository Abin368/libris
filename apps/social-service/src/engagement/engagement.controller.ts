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
  Patch,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  cursorPageQuerySchema,
  type CursorPageQuery,
} from '../social/dto/cursor.js';
import {
  activityIdParamSchema,
  commentBodySchema,
  commentIdParamSchema,
  type ActivityIdParam,
  type CommentBodyDto,
  type CommentDto,
  type CommentIdParam,
  type LikeStateDto,
  type PaginatedCommentsDto,
} from './dto/engagement.dto.js';
import { EngagementService } from './engagement.service.js';

/** Likes and comments on activities. Identity always comes from the JWT. */
@Controller('social/activities/:activityId')
export class EngagementController {
  constructor(
    @Inject(EngagementService) private readonly engagement: EngagementService,
  ) {}

  @Post('like')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  like(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
  ): Promise<LikeStateDto> {
    return this.engagement.like(user.id, activityId);
  }

  @Delete('like')
  @Header('Cache-Control', 'no-store')
  unlike(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
  ): Promise<LikeStateDto> {
    return this.engagement.unlike(user.id, activityId);
  }

  @Get('comments')
  @Header('Cache-Control', 'no-store')
  listComments(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
    @Query({ schema: cursorPageQuerySchema }) query: CursorPageQuery,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<PaginatedCommentsDto> {
    return this.engagement.listComments(
      user.id,
      activityId,
      query,
      requireBearer(authorization),
    );
  }

  @Post('comments')
  @Header('Cache-Control', 'no-store')
  addComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
    @Body({ schema: commentBodySchema }) dto: CommentBodyDto,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<CommentDto> {
    return this.engagement.addComment(
      user.id,
      activityId,
      dto.body,
      requireBearer(authorization),
    );
  }

  @Patch('comments/:commentId')
  @Header('Cache-Control', 'no-store')
  editComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
    @Param('commentId', { schema: commentIdParamSchema })
    commentId: CommentIdParam,
    @Body({ schema: commentBodySchema }) dto: CommentBodyDto,
    @Headers('authorization') authorization: string | undefined,
  ): Promise<CommentDto> {
    return this.engagement.editComment(
      user.id,
      activityId,
      commentId,
      dto.body,
      requireBearer(authorization),
    );
  }

  @Delete('comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async deleteComment(
    @CurrentUser() user: AuthenticatedUser,
    @Param('activityId', { schema: activityIdParamSchema })
    activityId: ActivityIdParam,
    @Param('commentId', { schema: commentIdParamSchema })
    commentId: CommentIdParam,
  ): Promise<void> {
    await this.engagement.deleteComment(user.id, activityId, commentId);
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

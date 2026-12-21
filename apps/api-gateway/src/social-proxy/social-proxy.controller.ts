import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { AuthRateLimitGuard } from '../rate-limit/auth-rate-limit.guard.js';
import {
  SocialActivityReadRateLimit,
  SocialDiscoveryRateLimit,
  SocialEngagementRateLimit,
  SocialFriendRequestRateLimit,
} from '../rate-limit/auth-rate-limit.decorator.js';
import {
  type SocialServicePath,
  type SocialUpstreamMethod,
  SocialProxyService,
} from './social-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface SocialProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface SocialProxiedReply {
  status(code: number): SocialProxiedReply;
  headers(values: Record<string, string | string[]>): SocialProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/social/*` endpoints. Each route is declared explicitly and
 * mapped to a fixed social-service path — no wildcard proxying.
 *
 * The gateway does not authenticate: the social-service verifies the access
 * token itself.
 */
@Controller('api/social')
@UseGuards(AuthRateLimitGuard)
export class SocialProxyController {
  constructor(
    @Inject(SocialProxyService)
    private readonly proxy: SocialProxyService,
  ) {}

  @Post('follow/:userId')
  follow(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/follow/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Delete('follow/:userId')
  unfollow(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/follow/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Get('followers/:userId')
  followers(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/social/followers/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Get('following/:userId')
  following(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/social/following/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Get('follow/me')
  followMe(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/follow/me', req, reply);
  }

  @Get('follow/me/counts')
  followMeCounts(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/follow/me/counts', req, reply);
  }

  @Get('feed')
  feed(@Req() req: SocialProxiedRequest, @Res() reply: SocialProxiedReply) {
    return this.forward('GET', '/social/feed', req, reply);
  }

  @Get('feed/friends')
  friendFeed(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/feed/friends', req, reply);
  }

  @Get('activities/:activityId')
  activity(
    @Param('activityId') activityId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/social/activities/${encodeURIComponent(activityId)}`,
      req,
      reply,
    );
  }

  @Post('activities/:activityId/like')
  @SocialEngagementRateLimit()
  likeActivity(
    @Param('activityId') activityId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/activities/${encodeURIComponent(activityId)}/like`,
      req,
      reply,
    );
  }

  @Delete('activities/:activityId/like')
  @SocialEngagementRateLimit()
  unlikeActivity(
    @Param('activityId') activityId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/activities/${encodeURIComponent(activityId)}/like`,
      req,
      reply,
    );
  }

  @Get('activities/:activityId/comments')
  activityComments(
    @Param('activityId') activityId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/social/activities/${encodeURIComponent(activityId)}/comments`,
      req,
      reply,
    );
  }

  @Post('activities/:activityId/comments')
  @SocialEngagementRateLimit()
  addActivityComment(
    @Param('activityId') activityId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/activities/${encodeURIComponent(activityId)}/comments`,
      req,
      reply,
    );
  }

  @Patch('activities/:activityId/comments/:commentId')
  @SocialEngagementRateLimit()
  editActivityComment(
    @Param('activityId') activityId: string,
    @Param('commentId') commentId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'PATCH',
      `/social/activities/${encodeURIComponent(activityId)}/comments/${encodeURIComponent(commentId)}`,
      req,
      reply,
    );
  }

  @Delete('activities/:activityId/comments/:commentId')
  @SocialEngagementRateLimit()
  deleteActivityComment(
    @Param('activityId') activityId: string,
    @Param('commentId') commentId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/activities/${encodeURIComponent(activityId)}/comments/${encodeURIComponent(commentId)}`,
      req,
      reply,
    );
  }

  @Get('discovery/profiles')
  @SocialDiscoveryRateLimit()
  discovery(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/discovery/profiles', req, reply);
  }

  @Post('friend-requests')
  @SocialFriendRequestRateLimit()
  sendFriendRequest(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('POST', '/social/friend-requests', req, reply);
  }

  @Get('friend-requests/incoming')
  incomingFriendRequests(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/friend-requests/incoming', req, reply);
  }

  @Get('friend-requests/outgoing')
  outgoingFriendRequests(
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward('GET', '/social/friend-requests/outgoing', req, reply);
  }

  @Post('friend-requests/:requestId/accept')
  acceptFriendRequest(
    @Param('requestId') requestId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/friend-requests/${encodeURIComponent(requestId)}/accept`,
      req,
      reply,
    );
  }

  @Post('friend-requests/:requestId/reject')
  rejectFriendRequest(
    @Param('requestId') requestId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/friend-requests/${encodeURIComponent(requestId)}/reject`,
      req,
      reply,
    );
  }

  @Delete('friend-requests/:requestId')
  cancelFriendRequest(
    @Param('requestId') requestId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/friend-requests/${encodeURIComponent(requestId)}`,
      req,
      reply,
    );
  }

  @Get('friends')
  friends(@Req() req: SocialProxiedRequest, @Res() reply: SocialProxiedReply) {
    return this.forward('GET', '/social/friends', req, reply);
  }

  @Delete('friends/:userId')
  unfriend(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/friends/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Get('blocks')
  blocks(@Req() req: SocialProxiedRequest, @Res() reply: SocialProxiedReply) {
    return this.forward('GET', '/social/blocks', req, reply);
  }

  @Post('blocks/:userId')
  block(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/social/blocks/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Delete('blocks/:userId')
  unblock(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/social/blocks/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  @Get('users/:userId/activities')
  @SocialActivityReadRateLimit()
  userActivities(
    @Param('userId') userId: string,
    @Req() req: SocialProxiedRequest,
    @Res() reply: SocialProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/social/users/${encodeURIComponent(userId)}/activities`,
      req,
      reply,
    );
  }

  private async forward(
    method: SocialUpstreamMethod,
    path: SocialServicePath,
    req: SocialProxiedRequest,
    reply: SocialProxiedReply,
  ): Promise<void> {
    const queryStart = req.url.indexOf('?');
    const upstream = await this.proxy.forward({
      method,
      path,
      query: queryStart === -1 ? '' : req.url.slice(queryStart + 1),
      headers: req.headers,
      body: req.rawBody,
    });

    reply
      .status(upstream.status)
      .headers(upstream.headers)
      .send(upstream.body.length > 0 ? upstream.body : undefined);
  }
}
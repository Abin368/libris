import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';

import {
  type SocialServicePath,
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

  @Get('users/:userId/activities')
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
    method: 'GET' | 'POST' | 'DELETE',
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
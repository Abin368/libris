import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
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
import { UserProfileRateLimit } from '../rate-limit/auth-rate-limit.decorator.js';
import {
  type UserServicePath,
  UserProxyService,
} from './user-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface UserProxiedRequest {
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface UserProxiedReply {
  status(code: number): UserProxiedReply;
  headers(values: Record<string, string | string[]>): UserProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * The frontend's `/api/users/*` profile endpoints. Each route is declared explicitly
 * and mapped to a fixed user-service path, so nothing outside this list is
 * ever proxied and no client-supplied path reaches the upstream URL.
 *
 * The gateway does not authenticate: the user-service verifies the access
 * token itself. Public profile lookups are rate limited per client IP.
 */
@Controller('api/users')
@UseGuards(AuthRateLimitGuard)
export class UserProxyController {
  constructor(
    @Inject(UserProxyService) private readonly proxy: UserProxyService,
  ) {}

  @Get('me')
  getMe(@Req() req: UserProxiedRequest, @Res() reply: UserProxiedReply) {
    return this.forward('GET', '/profiles/me', req, reply);
  }

  @Patch('me')
  updateMe(@Req() req: UserProxiedRequest, @Res() reply: UserProxiedReply) {
    return this.forward('PATCH', '/profiles/me', req, reply);
  }

  @Post('profiles/batch')
  batchProfiles(
    @Req() req: UserProxiedRequest,
    @Res() reply: UserProxiedReply,
  ) {
    return this.forward('POST', '/profiles/batch', req, reply);
  }

  @Get('by-libris-id/:librisId')
  @UserProfileRateLimit()
  getByLibrisId(
    @Param('librisId') librisId: string,
    @Req() req: UserProxiedRequest,
    @Res() reply: UserProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/profiles/by-libris-id/${encodeURIComponent(librisId)}`,
      req,
      reply,
    );
  }

  @Get(':userId')
  @UserProfileRateLimit()
  getById(
    @Param('userId') userId: string,
    @Req() req: UserProxiedRequest,
    @Res() reply: UserProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/profiles/${encodeURIComponent(userId)}`,
      req,
      reply,
    );
  }

  private async forward(
    method: 'GET' | 'PATCH' | 'POST',
    path: UserServicePath,
    req: UserProxiedRequest,
    reply: UserProxiedReply,
  ): Promise<void> {
    const upstream = await this.proxy.forward({
      method,
      path,
      headers: req.headers,
      body: req.rawBody,
    });

    reply
      .status(upstream.status)
      .headers(upstream.headers)
      .send(upstream.body.length > 0 ? upstream.body : undefined);
  }
}
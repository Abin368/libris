import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Get,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';

import { AuthRateLimit } from '../rate-limit/auth-rate-limit.decorator.js';
import { AuthRateLimitGuard } from '../rate-limit/auth-rate-limit.guard.js';
import { AuthProxyService } from './auth-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface ProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface ProxiedReply {
  status(code: number): ProxiedReply;
  headers(values: Record<string, string | string[]>): ProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * The frontend's `/api/auth/*` endpoints. Each route is declared explicitly and
 * mapped to a fixed auth-service path, so nothing outside this list is ever
 * proxied and no client-supplied path reaches the upstream URL.
 *
 * The guard limits only handlers marked `@AuthRateLimit(...)`; logout, me and
 * OAuth callback are deliberately left unmarked so they stay available.
 */
@Controller('api/auth')
@UseGuards(AuthRateLimitGuard)
export class AuthProxyController {
  constructor(
    @Inject(AuthProxyService) private readonly proxy: AuthProxyService,
  ) {}

  @Post('register')
  @AuthRateLimit('register')
  register(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/register', req, reply);
  }

  @Post('register/resend')
  @AuthRateLimit('register')
  registerResend(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/register/resend', req, reply);
  }

  @Post('register/verify')
  @AuthRateLimit('passwordResetVerify')
  registerVerify(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/register/verify', req, reply);
  }

  @Post('login')
  @AuthRateLimit('login')
  login(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/login', req, reply);
  }

  @Post('refresh')
  @AuthRateLimit('refresh')
  refresh(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/refresh', req, reply);
  }

  @Post('logout')
  logout(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/logout', req, reply);
  }

  @Get('me')
  me(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/me', req, reply);
  }

  @Get('admins')
  listAdmins(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/admins', req, reply);
  }

  @Post('admins')
  @AuthRateLimit('adminCreate')
  createAdmin(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/admins', req, reply);
  }

  @Post('password-reset/request')
  @AuthRateLimit('passwordResetRequest')
  passwordResetRequest(
    @Req() req: ProxiedRequest,
    @Res() reply: ProxiedReply,
  ) {
    return this.forward('/auth/password-reset/request', req, reply);
  }

  @Post('password-reset/resend')
  @AuthRateLimit('passwordResetRequest')
  passwordResetResend(
    @Req() req: ProxiedRequest,
    @Res() reply: ProxiedReply,
  ) {
    return this.forward('/auth/password-reset/resend', req, reply);
  }

  @Post('password-reset/verify')
  @AuthRateLimit('passwordResetVerify')
  passwordResetVerify(
    @Req() req: ProxiedRequest,
    @Res() reply: ProxiedReply,
  ) {
    return this.forward('/auth/password-reset/verify', req, reply);
  }

  @Post('password-reset/complete')
  @AuthRateLimit('passwordResetComplete')
  passwordResetComplete(
    @Req() req: ProxiedRequest,
    @Res() reply: ProxiedReply,
  ) {
    return this.forward('/auth/password-reset/complete', req, reply);
  }

  @Get('oauth/google/start')
  @AuthRateLimit('oauthStart')
  oauthGoogleStart(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/oauth/google/start', req, reply);
  }

  @Get('oauth/google/callback')
  oauthGoogleCallback(
    @Req() req: ProxiedRequest,
    @Res() reply: ProxiedReply,
  ) {
    return this.forward('/auth/oauth/google/callback', req, reply);
  }

  @Post('oauth/google/link')
  @AuthRateLimit('login')
  oauthGoogleLink(@Req() req: ProxiedRequest, @Res() reply: ProxiedReply) {
    return this.forward('/auth/oauth/google/link', req, reply);
  }

  // `@Res()` without passthrough: Nest would otherwise replace the upstream
  // status (e.g. 200 from login) with its own default for the method (201).
  private async forward(
    path: string,
    req: ProxiedRequest,
    reply: ProxiedReply,
  ): Promise<void> {
    const queryStart = req.url.indexOf('?');
    const upstream = await this.proxy.forward({
      method: req.method,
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

import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';

import {
  type RecommendationServicePath,
  RecommendationProxyService,
} from './recommendation-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface RecommendationProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface RecommendationProxiedReply {
  status(code: number): RecommendationProxiedReply;
  headers(values: Record<string, string | string[]>): RecommendationProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/recommendations/*` endpoints. Each route is declared
 * explicitly and mapped to a fixed recommendation-service path — no wildcard
 * proxying.
 *
 * The gateway does not authenticate: the recommendation-service verifies the
 * access token itself.
 */
@Controller('api/recommendations')
export class RecommendationProxyController {
  constructor(
    @Inject(RecommendationProxyService)
    private readonly proxy: RecommendationProxyService,
  ) {}

  @Get('for-me')
  forMe(
    @Req() req: RecommendationProxiedRequest,
    @Res() reply: RecommendationProxiedReply,
  ) {
    return this.forward('GET', '/recommendations/for-me', req, reply);
  }

  @Get('popular')
  popular(
    @Req() req: RecommendationProxiedRequest,
    @Res() reply: RecommendationProxiedReply,
  ) {
    return this.forward('GET', '/recommendations/popular', req, reply);
  }

  @Get('discover')
  discover(
    @Req() req: RecommendationProxiedRequest,
    @Res() reply: RecommendationProxiedReply,
  ) {
    return this.forward('GET', '/recommendations/discover', req, reply);
  }

  @Get('similar/:bookId')
  similar(
    @Param('bookId') bookId: string,
    @Req() req: RecommendationProxiedRequest,
    @Res() reply: RecommendationProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/recommendations/similar/${encodeURIComponent(bookId)}`,
      req,
      reply,
    );
  }

  @Post('refresh')
  refresh(
    @Req() req: RecommendationProxiedRequest,
    @Res() reply: RecommendationProxiedReply,
  ) {
    return this.forward('POST', '/recommendations/refresh', req, reply);
  }

  private async forward(
    method: 'GET' | 'POST',
    path: RecommendationServicePath,
    req: RecommendationProxiedRequest,
    reply: RecommendationProxiedReply,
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

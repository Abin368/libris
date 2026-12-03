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
} from '@nestjs/common';

import {
  type ReviewServicePath,
  ReviewProxyService,
} from './review-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface ReviewProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface ReviewProxiedReply {
  status(code: number): ReviewProxiedReply;
  headers(values: Record<string, string | string[]>): ReviewProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/reviews/*` endpoints. Each route is declared explicitly and
 * mapped to a fixed review-service path — no wildcard proxying.
 *
 * The gateway does not authenticate: the review-service verifies the access
 * token itself.
 */
@Controller('api/reviews')
export class ReviewProxyController {
  constructor(
    @Inject(ReviewProxyService)
    private readonly proxy: ReviewProxyService,
  ) {}

  @Post()
  create(
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward('POST', '/reviews', req, reply);
  }

  @Get('me')
  getMine(
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward('GET', '/reviews/me', req, reply);
  }

  @Get('me/ratings')
  listMyRatings(
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward('GET', '/reviews/me/ratings', req, reply);
  }

  @Get('books/:bookId/summary')
  summary(
    @Param('bookId') bookId: string,
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/reviews/books/${encodeURIComponent(bookId)}/summary`,
      req,
      reply,
    );
  }

  @Get('books/:bookId')
  listForBook(
    @Param('bookId') bookId: string,
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/reviews/books/${encodeURIComponent(bookId)}`,
      req,
      reply,
    );
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward(
      'PATCH',
      `/reviews/${encodeURIComponent(id)}`,
      req,
      reply,
    );
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() req: ReviewProxiedRequest,
    @Res() reply: ReviewProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/reviews/${encodeURIComponent(id)}`,
      req,
      reply,
    );
  }

  private async forward(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: ReviewServicePath,
    req: ReviewProxiedRequest,
    reply: ReviewProxiedReply,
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

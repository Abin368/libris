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
  type ReadingServicePath,
  ReadingProxyService,
} from './reading-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface ReadingProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface ReadingProxiedReply {
  status(code: number): ReadingProxiedReply;
  headers(values: Record<string, string | string[]>): ReadingProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/library/*` endpoints. Each route is declared explicitly and
 * mapped to a fixed reading-service path — no wildcard proxying.
 *
 * The gateway does not authenticate: the reading-service verifies the access
 * token itself.
 */
@Controller('api/library')
export class ReadingProxyController {
  constructor(
    @Inject(ReadingProxyService)
    private readonly proxy: ReadingProxyService,
  ) {}

  @Post()
  create(
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward('POST', '/library', req, reply);
  }

  @Get()
  list(@Req() req: ReadingProxiedRequest, @Res() reply: ReadingProxiedReply) {
    return this.forward('GET', '/library', req, reply);
  }

  @Get('counts')
  counts(
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward('GET', '/library/counts', req, reply);
  }

  @Get(':id')
  getById(
    @Param('id') id: string,
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/library/${encodeURIComponent(id)}`,
      req,
      reply,
    );
  }

  @Patch(':id/status')
  updateStatus(
    @Param('id') id: string,
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward(
      'PATCH',
      `/library/${encodeURIComponent(id)}/status`,
      req,
      reply,
    );
  }

  @Patch(':id/progress')
  updateProgress(
    @Param('id') id: string,
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward(
      'PATCH',
      `/library/${encodeURIComponent(id)}/progress`,
      req,
      reply,
    );
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() req: ReadingProxiedRequest,
    @Res() reply: ReadingProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/library/${encodeURIComponent(id)}`,
      req,
      reply,
    );
  }

  private async forward(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    path: ReadingServicePath,
    req: ReadingProxiedRequest,
    reply: ReadingProxiedReply,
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

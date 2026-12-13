import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Get,
  Inject,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { AuthRateLimit } from '../rate-limit/auth-rate-limit.decorator.js';
import { AuthRateLimitGuard } from '../rate-limit/auth-rate-limit.guard.js';

import {
  type BookCatalogServicePath,
  BookCatalogProxyService,
} from './book-catalog-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface BookCatalogProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface BookCatalogProxiedReply {
  status(code: number): BookCatalogProxiedReply;
  headers(values: Record<string, string | string[]>): BookCatalogProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/books/*` endpoints. Each route is declared explicitly and
 * mapped to a fixed book-catalog-service path — no wildcard proxying.
 *
 * The gateway does not authenticate: the book-catalog-service verifies the
 * access token itself.
 */
@Controller('api/books')
export class BookCatalogProxyController {
  constructor(
    @Inject(BookCatalogProxyService)
    private readonly proxy: BookCatalogProxyService,
  ) {}

  @Get('guest/search')
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('guestCatalog')
  guestSearch(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/guest/search', req, reply);
  }

  @Get('guest/discovery')
  @UseGuards(AuthRateLimitGuard)
  @AuthRateLimit('guestCatalog')
  guestDiscovery(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/guest/discovery', req, reply);
  }

  @Get('search')
  search(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/search', req, reply);
  }

  @Get('discovery')
  discovery(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/discovery', req, reply);
  }

  @Post('cover-reports')
  createCoverReport(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('POST', '/books/cover-reports', req, reply);
  }

  @Get('cover-reports/me')
  listMyCoverReports(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/cover-reports/me', req, reply);
  }

  @Get('admin/cover-reports')
  listAdminCoverReports(
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', '/books/admin/cover-reports', req, reply);
  }

  @Post('admin/cover-reports/:id/review')
  reviewCoverReport(
    @Param('id') id: string,
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/books/admin/cover-reports/${encodeURIComponent(id)}/review`,
      req,
      reply,
    );
  }

  @Put('admin/books/:id/cover-override')
  setCoverOverride(
    @Param('id') id: string,
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward(
      'PUT',
      `/books/admin/books/${encodeURIComponent(id)}/cover-override`,
      req,
      reply,
    );
  }

  @Get('provider/google-books/:volumeId')
  getGoogleBooksVolume(
    @Param('volumeId') volumeId: string,
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward(
      'GET',
      `/books/provider/google-books/${encodeURIComponent(volumeId)}`,
      req,
      reply,
    );
  }

  @Post('import/google-books/:volumeId')
  importGoogleBooksVolume(
    @Param('volumeId') volumeId: string,
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward(
      'POST',
      `/books/import/google-books/${encodeURIComponent(volumeId)}`,
      req,
      reply,
    );
  }

  @Get(':id')
  getById(
    @Param('id') id: string,
    @Req() req: BookCatalogProxiedRequest,
    @Res() reply: BookCatalogProxiedReply,
  ) {
    return this.forward('GET', `/books/${encodeURIComponent(id)}`, req, reply);
  }

  private async forward(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: BookCatalogServicePath,
    req: BookCatalogProxiedRequest,
    reply: BookCatalogProxiedReply,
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

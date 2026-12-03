import type { IncomingHttpHeaders } from 'node:http';

import {
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Req,
  Res,
} from '@nestjs/common';

import {
  type NotificationServicePath,
  NotificationProxyService,
} from './notification-proxy.service.js';

/** The part of Fastify's request this controller reads. */
export interface NotificationProxiedRequest {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  /** Present because the app is created with `rawBody: true`. */
  rawBody?: Buffer;
}

/** The part of Fastify's reply this controller writes. */
export interface NotificationProxiedReply {
  status(code: number): NotificationProxiedReply;
  headers(values: Record<string, string | string[]>): NotificationProxiedReply;
  send(payload?: Buffer): unknown;
}

/**
 * Frontend `/api/notifications/*` endpoints. Each route is declared
 * explicitly and mapped to a fixed notification-service path — no wildcard
 * proxying.
 *
 * The gateway does not authenticate: the notification-service verifies the
 * access token itself.
 */
@Controller('api/notifications')
export class NotificationProxyController {
  constructor(
    @Inject(NotificationProxyService)
    private readonly proxy: NotificationProxyService,
  ) {}

  @Get()
  list(
    @Req() req: NotificationProxiedRequest,
    @Res() reply: NotificationProxiedReply,
  ) {
    return this.forward('GET', '/notifications', req, reply);
  }

  @Get('unread-count')
  unreadCount(
    @Req() req: NotificationProxiedRequest,
    @Res() reply: NotificationProxiedReply,
  ) {
    return this.forward('GET', '/notifications/unread-count', req, reply);
  }

  @Patch('read-all')
  markAllRead(
    @Req() req: NotificationProxiedRequest,
    @Res() reply: NotificationProxiedReply,
  ) {
    return this.forward('PATCH', '/notifications/read-all', req, reply);
  }

  @Patch(':id/read')
  markRead(
    @Param('id') id: string,
    @Req() req: NotificationProxiedRequest,
    @Res() reply: NotificationProxiedReply,
  ) {
    return this.forward(
      'PATCH',
      `/notifications/${encodeURIComponent(id)}/read`,
      req,
      reply,
    );
  }

  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Req() req: NotificationProxiedRequest,
    @Res() reply: NotificationProxiedReply,
  ) {
    return this.forward(
      'DELETE',
      `/notifications/${encodeURIComponent(id)}`,
      req,
      reply,
    );
  }

  private async forward(
    method: 'GET' | 'PATCH' | 'DELETE',
    path: NotificationServicePath,
    req: NotificationProxiedRequest,
    reply: NotificationProxiedReply,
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

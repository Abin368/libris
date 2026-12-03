import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Patch,
  Query,
} from '@nestjs/common';

import type { AuthenticatedUser } from '../auth/authenticated-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  listNotificationsQuerySchema,
  notificationIdParamSchema,
  type ListNotificationsQuery,
  type NotificationIdParam,
} from './dto/notification-params.dto.js';
import type {
  NotificationDto,
  PaginatedNotificationsDto,
  UnreadCountDto,
} from './dto/notification-response.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller('notifications')
export class NotificationsController {
  constructor(
    @Inject(NotificationsService)
    private readonly notifications: NotificationsService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listNotificationsQuerySchema })
    query: ListNotificationsQuery,
  ): Promise<PaginatedNotificationsDto> {
    return this.notifications.list(user.id, query);
  }

  @Get('unread-count')
  @Header('Cache-Control', 'no-store')
  unreadCount(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<UnreadCountDto> {
    return this.notifications.unreadCount(user.id);
  }

  @Patch('read-all')
  @Header('Cache-Control', 'no-store')
  markAllRead(
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ updated: number }> {
    return this.notifications.markAllRead(user.id);
  }

  @Patch(':id/read')
  @Header('Cache-Control', 'no-store')
  markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: notificationIdParamSchema })
    id: NotificationIdParam,
  ): Promise<NotificationDto> {
    return this.notifications.markRead(user.id, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', { schema: notificationIdParamSchema })
    id: NotificationIdParam,
  ): Promise<void> {
    await this.notifications.delete(user.id, id);
  }
}

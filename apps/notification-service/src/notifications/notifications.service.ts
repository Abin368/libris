import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../prisma/prisma.service.js';
import type { ListNotificationsQuery } from './dto/notification-params.dto.js';
import type {
  NotificationDto,
  PaginatedNotificationsDto,
  UnreadCountDto,
} from './dto/notification-response.dto.js';

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async list(
    recipientId: string,
    query: ListNotificationsQuery,
  ): Promise<PaginatedNotificationsDto> {
    const where = {
      recipientId,
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: query.offset,
        take: query.limit,
      }),
    ]);

    return {
      items: rows.map(toDto),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async unreadCount(recipientId: string): Promise<UnreadCountDto> {
    const count = await this.prisma.notification.count({
      where: { recipientId, readAt: null },
    });
    return { count };
  }

  async markRead(
    recipientId: string,
    notificationId: string,
  ): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, recipientId },
    });
    if (existing === null) {
      throw new NotFoundException('Notification not found');
    }
    if (existing.readAt !== null) {
      return toDto(existing);
    }

    const updated = await this.prisma.notification.update({
      where: { id: existing.id },
      data: { readAt: new Date() },
    });
    return toDto(updated);
  }

  async markAllRead(recipientId: string): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  async delete(recipientId: string, notificationId: string): Promise<void> {
    const result = await this.prisma.notification.deleteMany({
      where: { id: notificationId, recipientId },
    });
    if (result.count === 0) {
      throw new NotFoundException('Notification not found');
    }
  }
}

function toDto(row: {
  id: string;
  type: NotificationDto['type'];
  actorId: string | null;
  resourceType: NotificationDto['resourceType'];
  resourceId: string | null;
  title: string;
  message: string;
  readAt: Date | null;
  createdAt: Date;
  eventId: string;
}): NotificationDto {
  return {
    id: row.id,
    type: row.type,
    actorId: row.actorId,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    title: row.title,
    message: row.message,
    readAt: row.readAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    eventId: row.eventId,
  };
}

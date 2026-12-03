import type {
  NotificationResourceType,
  NotificationType,
} from '../../generated/prisma/client.js';

export interface NotificationDto {
  id: string;
  type: NotificationType;
  actorId: string | null;
  resourceType: NotificationResourceType | null;
  resourceId: string | null;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
  eventId: string;
}

export interface PaginatedNotificationsDto {
  items: NotificationDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface UnreadCountDto {
  count: number;
}

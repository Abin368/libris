export type NotificationType =
  | 'USER_FOLLOWED'
  | 'REVIEW_PUBLISHED'
  | 'BOOK_COMPLETED'
  | 'READING_STARTED';

export type NotificationResourceType =
  | 'USER'
  | 'BOOK'
  | 'REVIEW'
  | 'LIBRARY_ENTRY';

export interface NotificationItem {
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

export interface PaginatedNotifications {
  items: NotificationItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface UnreadCountResponse {
  count: number;
}

export interface ListNotificationsParams {
  limit?: number;
  offset?: number;
  unreadOnly?: boolean;
}

export function notificationHref(item: NotificationItem): string | null {
  if (item.type === 'USER_FOLLOWED' && item.actorId) {
    return `/users/${item.actorId}`;
  }
  if (
    (item.resourceType === 'BOOK' || item.resourceType === 'REVIEW') &&
    item.resourceId
  ) {
    return `/books/${item.resourceId}`;
  }
  if (item.actorId) {
    return `/users/${item.actorId}`;
  }
  return null;
}

export function formatNotificationDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

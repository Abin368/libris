export type NotificationType =
  | 'USER_FOLLOWED'
  | 'REVIEW_PUBLISHED'
  | 'BOOK_COMPLETED'
  | 'READING_STARTED'
  | 'COVER_ISSUE_REPORTED'
  | 'FRIEND_REQUEST_SENT'
  | 'FRIEND_REQUEST_ACCEPTED'
  | 'ACTIVITY_LIKED'
  | 'ACTIVITY_COMMENTED';

export type NotificationResourceType =
  | 'USER'
  | 'BOOK'
  | 'REVIEW'
  | 'LIBRARY_ENTRY'
  | 'COVER_REPORT'
  | 'ACTIVITY';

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
  if (item.type === 'COVER_ISSUE_REPORTED') {
    if (item.resourceType === 'COVER_REPORT' && item.resourceId) {
      return `/admin/catalog/covers?reportId=${encodeURIComponent(item.resourceId)}`;
    }
    return '/admin/catalog/covers';
  }
  if (item.type === 'FRIEND_REQUEST_SENT') {
    return '/friends?tab=requests';
  }
  if (item.resourceType === 'ACTIVITY' && item.resourceId) {
    return `/activity/${encodeURIComponent(item.resourceId)}`;
  }
  if (
    (item.type === 'USER_FOLLOWED' || item.type === 'FRIEND_REQUEST_ACCEPTED') &&
    item.actorId
  ) {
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

export function notificationLinkLabel(item: NotificationItem): string {
  return item.type === 'FRIEND_REQUEST_SENT' ? 'Respond' : 'View';
}

/** Admin-portal-safe href; never points outside `/admin`. */
export function adminNotificationHref(item: NotificationItem): string | null {
  if (item.type === 'COVER_ISSUE_REPORTED') {
    return notificationHref(item);
  }
  // Other types are social/user-circle; keep admins inside the portal.
  return '/admin/notifications';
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

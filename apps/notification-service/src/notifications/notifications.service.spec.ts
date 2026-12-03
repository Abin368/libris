import { NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationsService } from './notifications.service.js';

const RECIPIENT = '0192f5a0-0000-7000-8000-000000000001';
const OTHER = '0192f5a0-0000-7000-8000-000000000002';
const NOTIFICATION_ID = '0192f5a0-0000-7000-8000-000000000010';

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: NOTIFICATION_ID,
    type: 'USER_FOLLOWED',
    actorId: OTHER,
    resourceType: 'USER',
    resourceId: OTHER,
    title: 'New follower',
    message: 'Someone started following you',
    readAt: null,
    createdAt: new Date('2026-03-26T12:00:00.000Z'),
    eventId: '0192f5a0-0000-7000-8000-000000000099',
    recipientId: RECIPIENT,
    ...overrides,
  };
}

describe('NotificationsService', () => {
  const prisma = {
    notification: {
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  };

  let service: NotificationsService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new NotificationsService(prisma as never);
  });

  it('lists newest first with unread filter', async () => {
    prisma.notification.count.mockResolvedValue(1);
    prisma.notification.findMany.mockResolvedValue([row()]);

    const result = await service.list(RECIPIENT, {
      limit: 10,
      offset: 0,
      unreadOnly: true,
    });

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { recipientId: RECIPIENT, readAt: null },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 10,
        skip: 0,
      }),
    );
    expect(result.total).toBe(1);
    expect(result.items[0]?.readAt).toBeNull();
  });

  it('returns unread count', async () => {
    prisma.notification.count.mockResolvedValue(4);
    await expect(service.unreadCount(RECIPIENT)).resolves.toEqual({
      count: 4,
    });
  });

  it('mark read is idempotent for already-read rows', async () => {
    const existing = row({
      readAt: new Date('2026-03-26T13:00:00.000Z'),
    });
    prisma.notification.findFirst.mockResolvedValue(existing);

    const result = await service.markRead(RECIPIENT, NOTIFICATION_ID);
    expect(prisma.notification.update).not.toHaveBeenCalled();
    expect(result.readAt).toBe('2026-03-26T13:00:00.000Z');
  });

  it('mark read updates unread rows owned by the user', async () => {
    prisma.notification.findFirst.mockResolvedValue(row());
    prisma.notification.update.mockResolvedValue(
      row({ readAt: new Date('2026-03-26T14:00:00.000Z') }),
    );

    const result = await service.markRead(RECIPIENT, NOTIFICATION_ID);
    expect(result.readAt).toBe('2026-03-26T14:00:00.000Z');
  });

  it('does not expose another user notification on mark read', async () => {
    prisma.notification.findFirst.mockResolvedValue(null);
    await expect(
      service.markRead(RECIPIENT, NOTIFICATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('mark all read updates only unread owned rows', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 2 });
    await expect(service.markAllRead(RECIPIENT)).resolves.toEqual({
      updated: 2,
    });
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { recipientId: RECIPIENT, readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });

  it('delete refuses missing or foreign notifications', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 0 });
    await expect(
      service.delete(RECIPIENT, NOTIFICATION_ID),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('delete removes owned notification', async () => {
    prisma.notification.deleteMany.mockResolvedValue({ count: 1 });
    await expect(
      service.delete(RECIPIENT, NOTIFICATION_ID),
    ).resolves.toBeUndefined();
  });
});

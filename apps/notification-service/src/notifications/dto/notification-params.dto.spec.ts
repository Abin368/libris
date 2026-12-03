import { describe, expect, it } from 'vitest';

import { listNotificationsQuerySchema } from './notification-params.dto.js';

describe('listNotificationsQuerySchema', () => {
  it('applies defaults', () => {
    const parsed = listNotificationsQuerySchema.parse({});
    expect(parsed).toEqual({ limit: 20, offset: 0, unreadOnly: false });
  });

  it('parses unreadOnly from string', () => {
    expect(
      listNotificationsQuerySchema.parse({ unreadOnly: 'true' }).unreadOnly,
    ).toBe(true);
    expect(
      listNotificationsQuerySchema.parse({ unreadOnly: 'false' }).unreadOnly,
    ).toBe(false);
  });

  it('rejects invalid pagination', () => {
    expect(() =>
      listNotificationsQuerySchema.parse({ limit: 0 }),
    ).toThrow();
    expect(() =>
      listNotificationsQuerySchema.parse({ offset: -1 }),
    ).toThrow();
  });
});

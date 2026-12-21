import {
  discoveryQuerySchema,
  sendFriendRequestSchema,
} from './friendship.dto.js';

describe('sendFriendRequestSchema', () => {
  it('accepts exactly one of userId or librisId', () => {
    expect(
      sendFriendRequestSchema.parse({
        userId: '0192f5a0-0000-7000-8000-000000000002',
      }).userId,
    ).toBe('0192f5a0-0000-7000-8000-000000000002');
    expect(sendFriendRequestSchema.parse({ librisId: 'LB-01234567' }).librisId).toBe(
      'LB-01234567',
    );
  });

  it('rejects both identifiers and unknown fields', () => {
    expect(() =>
      sendFriendRequestSchema.parse({
        userId: '0192f5a0-0000-7000-8000-000000000002',
        librisId: 'LB-01234567',
      }),
    ).toThrow();
    expect(() =>
      sendFriendRequestSchema.parse({
        userId: '0192f5a0-0000-7000-8000-000000000002',
        requesterId: 'spoof',
      }),
    ).toThrow();
  });
});

describe('discoveryQuerySchema', () => {
  it('requires two trimmed characters and caps pagination', () => {
    expect(() => discoveryQuerySchema.parse({ q: 'a' })).toThrow();
    expect(discoveryQuerySchema.parse({ q: '  re ' }).q).toBe('re');
    expect(() => discoveryQuerySchema.parse({ q: 're', limit: 51 })).toThrow();
  });
});

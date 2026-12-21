import { cursorPageQuerySchema, encodeCursor } from '../../social/dto/cursor.js';
import { commentBodySchema, COMMENT_MAX_LENGTH } from './engagement.dto.js';

describe('commentBodySchema', () => {
  it('trims and accepts a normal comment with newlines', () => {
    expect(commentBodySchema.parse({ body: '  Great pick!\nAgreed.  ' })).toEqual({
      body: 'Great pick!\nAgreed.',
    });
  });

  it.each([
    ['blank', { body: '   ' }],
    ['too long', { body: 'x'.repeat(COMMENT_MAX_LENGTH + 1) }],
    ['control characters', { body: 'hi\u0000there' }],
    ['spoofed author', { body: 'hi', authorId: 'someone-else' }],
    ['missing body', {}],
  ])('rejects %s', (_label, input) => {
    expect(commentBodySchema.safeParse(input).success).toBe(false);
  });
});

describe('cursorPageQuerySchema', () => {
  it('decodes a valid cursor and defaults the limit', () => {
    const at = new Date('2026-01-01T00:00:00.000Z');
    const id = '0192f5a0-0000-7000-8000-0000000000a1';
    expect(
      cursorPageQuerySchema.parse({ cursor: encodeCursor({ at, id }) }),
    ).toEqual({ limit: 20, cursor: { at, id } });
  });

  it.each(['garbage', Buffer.from('2026-01-01|not-a-uuid').toString('base64url')])(
    'rejects malformed cursor %s',
    (cursor) => {
      expect(cursorPageQuerySchema.safeParse({ cursor }).success).toBe(false);
    },
  );

  it('caps the page size', () => {
    expect(cursorPageQuerySchema.safeParse({ limit: '51' }).success).toBe(false);
  });
});

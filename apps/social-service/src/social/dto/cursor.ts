import { z } from 'zod';

/** Opaque keyset position: the (timestamp, id) of the last row returned. */
export interface KeysetCursor {
  readonly at: Date;
  readonly id: string;
}

const uuidSchema = z.uuid();

export function encodeCursor(cursor: KeysetCursor): string {
  return Buffer.from(
    `${cursor.at.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeCursor(raw: string): KeysetCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const separator = decoded.indexOf('|');
  if (separator <= 0) {
    return null;
  }
  const at = new Date(decoded.slice(0, separator));
  const id = decoded.slice(separator + 1);
  if (Number.isNaN(at.getTime()) || !uuidSchema.safeParse(id).success) {
    return null;
  }
  return { at, id };
}

/** Validates and decodes `?cursor=` so services only ever see a typed cursor. */
export const cursorField = z
  .string()
  .max(200)
  .transform((raw, ctx) => {
    const cursor = decodeCursor(raw);
    if (cursor === null) {
      ctx.addIssue({ code: 'custom', message: 'Invalid cursor' });
      return z.NEVER;
    }
    return cursor;
  });

export const cursorPageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: cursorField.optional(),
});

export type CursorPageQuery = z.infer<typeof cursorPageQuerySchema>;

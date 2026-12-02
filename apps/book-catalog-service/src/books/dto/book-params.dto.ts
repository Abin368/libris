import { z } from 'zod';

/** Libris book primary key (UUID, including UUID v7 from Prisma). */
export const bookIdParamSchema = z.uuid();

export type BookIdParam = z.infer<typeof bookIdParamSchema>;

/**
 * Google Books volume id path segment. Kept deliberately narrow so the value
 * is safe to forward as a single URL path segment.
 */
export const googleBooksVolumeIdParamSchema = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);

export type GoogleBooksVolumeIdParam = z.infer<
  typeof googleBooksVolumeIdParamSchema
>;

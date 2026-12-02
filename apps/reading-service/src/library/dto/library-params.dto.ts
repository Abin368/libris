import { z } from 'zod';

export const readingStatusSchema = z.enum([
  'WANT_TO_READ',
  'CURRENTLY_READING',
  'READ',
]);

/** Libris library entry primary key (UUID, including UUID v7 from Prisma). */
export const libraryEntryIdParamSchema = z.uuid();

export type LibraryEntryIdParam = z.infer<typeof libraryEntryIdParamSchema>;

export const listLibraryQuerySchema = z.object({
  status: readingStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListLibraryQuery = z.infer<typeof listLibraryQuerySchema>;

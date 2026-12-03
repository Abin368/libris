import { z } from 'zod';

/** Libris review primary key (UUID, including UUID v7 from Prisma). */
export const reviewIdParamSchema = z.uuid();

export type ReviewIdParam = z.infer<typeof reviewIdParamSchema>;

export const bookIdParamSchema = z.uuid();

export type BookIdParam = z.infer<typeof bookIdParamSchema>;

export const listBookReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListBookReviewsQuery = z.infer<typeof listBookReviewsQuerySchema>;

export const myReviewQuerySchema = z.object({
  bookId: z.uuid().optional(),
});

export type MyReviewQuery = z.infer<typeof myReviewQuerySchema>;

/** Paginated list of the caller's ratings (rating-only and written). */
export const listMyRatingsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListMyRatingsQuery = z.infer<typeof listMyRatingsQuerySchema>;

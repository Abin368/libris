import { z } from 'zod';

export const userIdParamSchema = z.uuid();

export type UserIdParam = z.infer<typeof userIdParamSchema>;

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
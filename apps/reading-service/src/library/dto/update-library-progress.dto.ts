import { z } from 'zod';

export const updateLibraryProgressSchema = z.object({
  currentPage: z.number().int().min(0),
});

export type UpdateLibraryProgressDto = z.infer<
  typeof updateLibraryProgressSchema
>;

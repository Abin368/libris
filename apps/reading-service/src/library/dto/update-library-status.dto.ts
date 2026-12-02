import { z } from 'zod';

import { readingStatusSchema } from './library-params.dto.js';

export const updateLibraryStatusSchema = z.object({
  status: readingStatusSchema,
});

export type UpdateLibraryStatusDto = z.infer<typeof updateLibraryStatusSchema>;

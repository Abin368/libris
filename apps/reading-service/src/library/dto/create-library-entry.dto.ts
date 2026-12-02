import { z } from 'zod';

import { readingStatusSchema } from './library-params.dto.js';

export const createLibraryEntrySchema = z.object({
  bookId: z.uuid(),
  status: readingStatusSchema.default('WANT_TO_READ'),
});

export type CreateLibraryEntryDto = z.infer<typeof createLibraryEntrySchema>;

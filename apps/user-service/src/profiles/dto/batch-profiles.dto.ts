import { z } from 'zod';

/**
 * Request body of `POST /profiles/batch`.
 *
 * Returns only profiles that exist; missing IDs are omitted (not an error).
 * Response `items` preserve the request order for found profiles.
 */
export const batchProfilesSchema = z
  .strictObject({
    ids: z
      .array(z.uuid())
      .min(1)
      .max(50)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'ids must be unique',
      }),
  });

export type BatchProfilesDto = z.infer<typeof batchProfilesSchema>;

export interface BatchProfilesResponse {
  items: import('./public-profile-response.dto.js').PublicProfileResponse[];
}
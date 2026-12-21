import { z } from 'zod';

export const searchProfilesQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export type SearchProfilesQuery = z.infer<typeof searchProfilesQuerySchema>;

export interface SearchProfilesResponse {
  items: import('./public-profile-response.dto.js').PublicProfileResponse[];
  total: number;
  limit: number;
  offset: number;
}

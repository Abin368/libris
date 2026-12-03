import { z } from 'zod';

import {
  PREFERRED_GENRES_MAX,
  isSupportedGenreId,
  normalizePreferredGenres,
} from '../genres.js';

export const DISPLAY_NAME_MAX_LENGTH = 100;
export const BIO_MAX_LENGTH = 500;
export const AVATAR_URL_MAX_LENGTH = 2048;

/** Only web URLs are accepted: no `javascript:`, `data:`, `file:` and so on. */
const httpUrlSchema = z.url({ protocol: /^https?$/ });

const preferredGenresSchema = z
  .array(z.string())
  .max(PREFERRED_GENRES_MAX)
  .transform((values, ctx) => {
    // Reject unknown tokens rather than silently dropping them. Duplicates
    // and casing differences are normalized away.
    const hasUnknown = values.some(
      (value) => !isSupportedGenreId(value.trim().toLowerCase()),
    );
    if (hasUnknown) {
      ctx.addIssue({
        code: 'custom',
        message: 'preferredGenres contains unsupported genre ids',
      });
      return z.NEVER;
    }
    return normalizePreferredGenres(values);
  });

/**
 * Request body of `PATCH /profiles/me`.
 *
 * - Every field is optional; omitted fields are left untouched.
 * - `displayName` is trimmed and can never be blank or `null`.
 * - `bio` and `avatarUrl` accept an explicit `null`, which clears the value.
 * - `preferredGenres` replaces the full list when provided (send `[]` to clear).
 * - `strictObject` rejects unknown properties (`id`, `createdAt`, user
 *   identity fields, ...) instead of silently stripping them.
 * - An empty object is rejected: there would be nothing to update.
 *
 * Lengths count UTF-16 code units, which is never less than the characters
 * the database column counts, so the schema cannot let through a value that
 * the `VarChar` limits would reject. Validation messages never echo the
 * submitted values.
 */
export const updateProfileSchema = z
  .strictObject({
    displayName: z
      .string()
      .trim()
      .min(1)
      .max(DISPLAY_NAME_MAX_LENGTH)
      .optional(),
    bio: z.string().max(BIO_MAX_LENGTH).nullable().optional(),
    avatarUrl: z
      .string()
      .max(AVATAR_URL_MAX_LENGTH)
      .regex(/^\S+$/) // no surrounding or embedded whitespace is stored
      .pipe(httpUrlSchema)
      .nullable()
      .optional(),
    preferredGenres: preferredGenresSchema.optional(),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'At least one profile field must be provided',
  });

export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;

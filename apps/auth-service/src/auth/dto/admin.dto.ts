import { z } from 'zod';

import {
  normalizedEmailSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './register.dto.js';

/**
 * Request body of `POST /auth/admins`.
 *
 * - Email is normalized the same way as registration/login.
 * - Temporary password is validated as-is (never trimmed).
 * - Role is never accepted from the client; the service always assigns ADMIN.
 * - `strictObject` rejects unknown properties instead of silently stripping them.
 */
export const createAdminSchema = z.strictObject({
  email: normalizedEmailSchema,
  temporaryPassword: z
    .string()
    .min(PASSWORD_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH),
});

export type CreateAdminDto = z.infer<typeof createAdminSchema>;

import { z } from 'zod';

import { PASSWORD_MAX_LENGTH, normalizedEmailSchema } from './register.dto.js';

/**
 * Request body of `POST /auth/login`.
 *
 * - The email is normalized exactly as in registration.
 * - The password is only bounded (never trimmed, no complexity rules): the
 *   policy applies when a password is chosen, and login must accept whatever
 *   was stored. The upper bound keeps Argon2 work and request size bounded.
 * - `strictObject` rejects unknown properties.
 *
 * Validation messages never echo the submitted values.
 */
export const loginSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export type LoginDto = z.infer<typeof loginSchema>;

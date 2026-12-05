import { z } from 'zod';

export const PASSWORD_MIN_LENGTH = 12;
// Upper bound to keep hashing cost bounded and prevent request-size abuse.
export const PASSWORD_MAX_LENGTH = 128;
// Maximum length of an email address (RFC 5321).
export const EMAIL_MAX_LENGTH = 254;

/**
 * The single definition of how an email is normalized (trimmed + lower-cased
 * *before* validation). Shared by registration and login so both always look
 * up the exact form stored in the database.
 */
export const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(EMAIL_MAX_LENGTH));

/**
 * Request body of `POST /auth/register` (starts email OTP verification).
 *
 * - The email is normalized (see `normalizedEmailSchema`), so the service
 *   always receives the form stored in the database.
 * - The password is validated as-is: it is never trimmed or otherwise modified.
 * - `strictObject` rejects unknown properties instead of silently stripping them.
 *
 * Validation messages never echo the submitted values.
 */
export const registerSchema = z.strictObject({
  email: normalizedEmailSchema,
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export type RegisterDto = z.infer<typeof registerSchema>;

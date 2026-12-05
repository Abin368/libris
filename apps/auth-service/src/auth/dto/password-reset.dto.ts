import { z } from 'zod';

import {
  normalizedEmailSchema,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './register.dto.js';

export const passwordResetRequestSchema = z.strictObject({
  email: normalizedEmailSchema,
});

export type PasswordResetRequestDto = z.infer<typeof passwordResetRequestSchema>;

export const passwordResetResendSchema = z.strictObject({
  challengeId: z.string().uuid(),
});

export type PasswordResetResendDto = z.infer<typeof passwordResetResendSchema>;

export const passwordResetVerifySchema = z.strictObject({
  challengeId: z.string().uuid(),
  otp: z
    .string()
    .regex(/^\d{6}$/, 'OTP must be a six-digit code'),
});

export type PasswordResetVerifyDto = z.infer<typeof passwordResetVerifySchema>;

export const passwordResetCompleteSchema = z.strictObject({
  resetToken: z.string().min(20).max(200),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  confirmPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

export type PasswordResetCompleteDto = z.infer<
  typeof passwordResetCompleteSchema
>;

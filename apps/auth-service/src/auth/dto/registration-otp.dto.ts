import { z } from 'zod';

export const registrationResendSchema = z.strictObject({
  challengeId: z.string().uuid(),
});

export type RegistrationResendDto = z.infer<typeof registrationResendSchema>;

export const registrationVerifySchema = z.strictObject({
  challengeId: z.string().uuid(),
  otp: z.string().regex(/^\d{6}$/, 'OTP must be a six-digit code'),
});

export type RegistrationVerifyDto = z.infer<typeof registrationVerifySchema>;

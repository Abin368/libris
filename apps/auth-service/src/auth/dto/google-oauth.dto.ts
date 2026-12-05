import { z } from 'zod';

import { PASSWORD_MAX_LENGTH } from './register.dto.js';

export const googleOAuthLinkSchema = z.strictObject({
  linkChallengeId: z.string().uuid(),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});

export type GoogleOAuthLinkDto = z.infer<typeof googleOAuthLinkSchema>;

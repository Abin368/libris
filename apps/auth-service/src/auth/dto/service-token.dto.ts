import { z } from 'zod';

/**
 * Request body of `POST /internal/oauth/token` (client credentials).
 * Callers cannot request scopes or select a service identity.
 */
export const serviceTokenRequestSchema = z.strictObject({
  grant_type: z.literal('client_credentials'),
  client_id: z.string().trim().min(1).max(255),
  client_secret: z.string().min(1).max(512),
});

export type ServiceTokenRequestDto = z.infer<typeof serviceTokenRequestSchema>;

export interface ServiceTokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
}

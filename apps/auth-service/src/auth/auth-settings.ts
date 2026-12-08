import { createPrivateKey, createPublicKey, type KeyObject } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  type EnvironmentVariables,
  normalizePemKey,
} from '../config/env.validation.js';
import {
  NOTIFICATION_SERVICE_ID,
  NOTIFICATION_SERVICE_PERMISSIONS,
} from './service-auth.constants.js';

/** Options shared by `Set-Cookie` and its clearing counterpart. */
export interface RefreshCookieOptions {
  readonly httpOnly: true;
  readonly secure: boolean;
  readonly sameSite: 'strict';
  readonly path: string;
}

/** Environment-configured S2S client (hash of secret only; never the secret). */
export interface ServiceClientConfig {
  readonly serviceId: string;
  readonly clientId: string;
  readonly clientSecretHash: string;
  readonly permissions: readonly string[];
}

/**
 * Typed, read-once view of the authentication settings in the validated
 * environment, so no other class touches raw configuration keys.
 */
@Injectable()
export class AuthSettings {
  readonly jwtPrivateKey: KeyObject;
  readonly jwtPublicKey: KeyObject;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;
  readonly accessTokenTtlSeconds: number;
  readonly refreshTokenTtlSeconds: number;
  readonly refreshCookieName = 'refresh_token';
  readonly refreshCookieOptions: RefreshCookieOptions;

  /** Separate ES256 key pair for service tokens; null when S2S is not configured. */
  readonly jwtServicePrivateKey: KeyObject | null;
  readonly jwtServicePublicKey: KeyObject | null;
  readonly jwtServiceAudience: string;
  readonly serviceTokenTtlSeconds: number;
  readonly s2sEnabled: boolean;
  readonly s2sClients: readonly ServiceClientConfig[];
  readonly s2sTokenMaxRequestsPerIp: number;
  readonly s2sTokenRequestWindowSeconds: number;

  readonly otpHashPepper: string;
  readonly passwordResetOtpTtlSeconds: number;
  readonly passwordResetResendCooldownSeconds: number;
  readonly passwordResetMaxAttempts: number;
  readonly passwordResetTokenTtlSeconds: number;
  readonly passwordResetMaxRequestsPerEmail: number;
  readonly passwordResetMaxRequestsPerIp: number;
  readonly passwordResetRequestWindowSeconds: number;

  readonly emailProvider: 'console' | 'resend';
  readonly emailFrom: string;
  readonly resendApiKey: string;

  readonly googleOAuthClientId: string;
  readonly googleOAuthClientSecret: string;
  readonly googleOAuthCallbackUrl: string;
  readonly oauthFrontendBaseUrl: string;
  readonly oauthAllowedReturnOrigins: readonly string[];
  readonly oauthStateTtlSeconds: number;
  readonly oauthLinkChallengeTtlSeconds: number;
  readonly oauthStartMaxRequestsPerIp: number;
  readonly oauthStartRequestWindowSeconds: number;
  readonly googleOAuthEnabled: boolean;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    const privateKeyPem = normalizePemKey(
      config.get('JWT_ACCESS_PRIVATE_KEY', { infer: true }),
    );
    this.jwtPrivateKey = createPrivateKey({
      key: privateKeyPem,
      format: 'pem',
    });
    this.jwtPublicKey = createPublicKey(this.jwtPrivateKey);
    this.jwtIssuer = config.get('JWT_ISSUER', { infer: true });
    this.jwtAudience = config.get('JWT_AUDIENCE', { infer: true });
    this.accessTokenTtlSeconds = config.get('JWT_ACCESS_TTL_SECONDS', {
      infer: true,
    });
    this.refreshTokenTtlSeconds = config.get('REFRESH_TOKEN_TTL_SECONDS', {
      infer: true,
    });
    this.refreshCookieOptions = {
      // Not readable from JavaScript, so XSS cannot steal the refresh token.
      httpOnly: true,
      // Only sent over HTTPS in production (plain HTTP is allowed locally).
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
      // The cookie is only needed for same-site calls to /auth/refresh and
      // /auth/logout, so cross-site requests never carry it (CSRF defence).
      sameSite: 'strict',
      path: config.get('REFRESH_COOKIE_PATH', { infer: true }),
    };

    const servicePrivateKeyPem = config
      .get('JWT_SERVICE_PRIVATE_KEY', { infer: true })
      .trim();
    if (servicePrivateKeyPem.length > 0) {
      this.jwtServicePrivateKey = createPrivateKey({
        key: normalizePemKey(servicePrivateKeyPem),
        format: 'pem',
      });
      this.jwtServicePublicKey = createPublicKey(this.jwtServicePrivateKey);
    } else {
      this.jwtServicePrivateKey = null;
      this.jwtServicePublicKey = null;
    }
    this.jwtServiceAudience = config.get('JWT_SERVICE_AUDIENCE', {
      infer: true,
    });
    this.serviceTokenTtlSeconds = config.get('JWT_SERVICE_TTL_SECONDS', {
      infer: true,
    });

    const notificationClientId = config.get('S2S_NOTIFICATION_CLIENT_ID', {
      infer: true,
    });
    const notificationSecretHash = config.get(
      'S2S_NOTIFICATION_CLIENT_SECRET_HASH',
      { infer: true },
    );
    this.s2sClients =
      notificationClientId.length > 0 && notificationSecretHash.length > 0
        ? [
            {
              serviceId: NOTIFICATION_SERVICE_ID,
              clientId: notificationClientId,
              clientSecretHash: notificationSecretHash.toLowerCase(),
              permissions: NOTIFICATION_SERVICE_PERMISSIONS,
            },
          ]
        : [];
    this.s2sEnabled =
      this.jwtServicePrivateKey !== null && this.s2sClients.length > 0;
    this.s2sTokenMaxRequestsPerIp = config.get('S2S_TOKEN_MAX_REQUESTS_PER_IP', {
      infer: true,
    });
    this.s2sTokenRequestWindowSeconds = config.get(
      'S2S_TOKEN_REQUEST_WINDOW_SECONDS',
      { infer: true },
    );

    this.otpHashPepper = config.get('OTP_HASH_PEPPER', { infer: true });
    this.passwordResetOtpTtlSeconds = config.get(
      'PASSWORD_RESET_OTP_TTL_SECONDS',
      { infer: true },
    );
    this.passwordResetResendCooldownSeconds = config.get(
      'PASSWORD_RESET_RESEND_COOLDOWN_SECONDS',
      { infer: true },
    );
    this.passwordResetMaxAttempts = config.get('PASSWORD_RESET_MAX_ATTEMPTS', {
      infer: true,
    });
    this.passwordResetTokenTtlSeconds = config.get(
      'PASSWORD_RESET_TOKEN_TTL_SECONDS',
      { infer: true },
    );
    this.passwordResetMaxRequestsPerEmail = config.get(
      'PASSWORD_RESET_MAX_REQUESTS_PER_EMAIL',
      { infer: true },
    );
    this.passwordResetMaxRequestsPerIp = config.get(
      'PASSWORD_RESET_MAX_REQUESTS_PER_IP',
      { infer: true },
    );
    this.passwordResetRequestWindowSeconds = config.get(
      'PASSWORD_RESET_REQUEST_WINDOW_SECONDS',
      { infer: true },
    );

    this.emailProvider = config.get('EMAIL_PROVIDER', { infer: true });
    this.emailFrom = config.get('EMAIL_FROM', { infer: true });
    this.resendApiKey = config.get('RESEND_API_KEY', { infer: true });

    this.googleOAuthClientId = config.get('GOOGLE_OAUTH_CLIENT_ID', {
      infer: true,
    });
    this.googleOAuthClientSecret = config.get('GOOGLE_OAUTH_CLIENT_SECRET', {
      infer: true,
    });
    this.googleOAuthCallbackUrl = config.get('GOOGLE_OAUTH_CALLBACK_URL', {
      infer: true,
    });
    this.oauthFrontendBaseUrl = config.get('OAUTH_FRONTEND_BASE_URL', {
      infer: true,
    });
    this.oauthAllowedReturnOrigins = config
      .get('OAUTH_ALLOWED_RETURN_ORIGINS', { infer: true })
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
    this.oauthStateTtlSeconds = config.get('OAUTH_STATE_TTL_SECONDS', {
      infer: true,
    });
    this.oauthLinkChallengeTtlSeconds = config.get(
      'OAUTH_LINK_CHALLENGE_TTL_SECONDS',
      { infer: true },
    );
    this.oauthStartMaxRequestsPerIp = config.get(
      'OAUTH_START_MAX_REQUESTS_PER_IP',
      { infer: true },
    );
    this.oauthStartRequestWindowSeconds = config.get(
      'OAUTH_START_REQUEST_WINDOW_SECONDS',
      { infer: true },
    );
    this.googleOAuthEnabled =
      this.googleOAuthClientId.length > 0 &&
      this.googleOAuthClientSecret.length > 0 &&
      this.googleOAuthCallbackUrl.length > 0 &&
      this.oauthFrontendBaseUrl.length > 0;
  }
}

import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { EmailModule } from '../email/email.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AccessTokenService } from './access-token.service.js';
import { AdminCreateRateLimiter } from './admin-create-rate-limiter.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthSettings } from './auth-settings.js';
import { GoogleOAuthService } from './google-oauth.service.js';
import { InternalController } from './internal.controller.js';
import { InternalRouteGuard } from './internal-route.guard.js';
import { OAuthStartRateLimiter } from './oauth-start-rate-limiter.js';
import { OtpService } from './otp.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './password.service.js';
import { RefreshCookieService } from './refresh-cookie.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { RegistrationService } from './registration.service.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';
import { RolesGuard } from './roles.guard.js';
import { ServiceClientCredentialsService } from './service-client-credentials.service.js';
import { ServiceTokenGuard } from './service-token.guard.js';
import { ServiceTokenRateLimiter } from './service-token-rate-limiter.js';
import { ServiceTokenService } from './service-token.service.js';

@Module({
  imports: [PrismaModule, JwtModule.register({}), EmailModule, OutboxWriterModule],
  controllers: [AuthController, InternalController],
  providers: [
    AuthService,
    AuthSettings,
    AccessTokenService,
    ServiceTokenService,
    ServiceClientCredentialsService,
    ServiceTokenGuard,
    ServiceTokenRateLimiter,
    InternalRouteGuard,
    // Global: every route in the app requires a token unless marked @Public().
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    // Global: enforces `@Roles(...)` after authentication when present.
    { provide: APP_GUARD, useClass: RolesGuard },
    // Global: internal controllers must declare an explicit auth mode.
    { provide: APP_GUARD, useClass: InternalRouteGuard },
    RefreshTokenService,
    RefreshCookieService,
    PasswordService,
    OtpService,
    PasswordResetService,
    RegistrationService,
    OAuthStartRateLimiter,
    AdminCreateRateLimiter,
    GoogleOAuthService,
    UserRegistrationBackfillService,
  ],
})
export class AuthModule {}

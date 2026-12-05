import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { EmailModule } from '../email/email.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { AccessTokenService } from './access-token.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { AuthSettings } from './auth-settings.js';
import { GoogleOAuthService } from './google-oauth.service.js';
import { OAuthStartRateLimiter } from './oauth-start-rate-limiter.js';
import { OtpService } from './otp.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './password.service.js';
import { RefreshCookieService } from './refresh-cookie.service.js';
import { RefreshTokenService } from './refresh-token.service.js';
import { RegistrationService } from './registration.service.js';

@Module({
  imports: [PrismaModule, JwtModule.register({}), EmailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthSettings,
    AccessTokenService,
    // Global: every route in the app requires a token unless marked @Public().
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    RefreshTokenService,
    RefreshCookieService,
    PasswordService,
    OtpService,
    PasswordResetService,
    RegistrationService,
    OAuthStartRateLimiter,
    GoogleOAuthService,
  ],
})
export class AuthModule {}

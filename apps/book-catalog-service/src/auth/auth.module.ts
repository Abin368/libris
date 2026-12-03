import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { AccessTokenGuard } from './access-token.guard.js';
import { AccessTokenVerifier } from './access-token-verifier.js';
import { AuthSettings } from './auth-settings.js';
import { RolesGuard } from './roles.guard.js';

@Module({
  // No signing options: this module only verifies, with the public key.
  imports: [JwtModule.register({})],
  providers: [
    AuthSettings,
    AccessTokenVerifier,
    // Global: every route in the app requires a token unless marked @Public().
    { provide: APP_GUARD, useClass: AccessTokenGuard },
    // Global: enforces `@Roles(...)` after authentication when present.
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AuthModule {}

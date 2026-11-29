import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';

import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { AuthRateLimitOptions } from './auth-rate-limit.options.js';
import { ClientIpResolver } from './client-ip.resolver.js';
import { RateLimitSettingsModule } from './rate-limit-settings.module.js';

/** Exports what a controller needs to use `AuthRateLimitGuard`. */
@Module({
  imports: [
    RateLimitSettingsModule,
    ThrottlerModule.forRootAsync({
      imports: [RateLimitSettingsModule],
      useClass: AuthRateLimitOptions,
    }),
  ],
  providers: [ClientIpResolver, AuthRateLimitGuard],
  exports: [RateLimitSettingsModule, ClientIpResolver, AuthRateLimitGuard],
})
export class RateLimitModule {}

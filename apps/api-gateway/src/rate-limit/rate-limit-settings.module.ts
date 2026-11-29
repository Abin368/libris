import { Module } from '@nestjs/common';

import { RateLimitSettings } from './rate-limit.settings.js';

/** Its own module so the throttler can be configured from the settings. */
@Module({
  providers: [RateLimitSettings],
  exports: [RateLimitSettings],
})
export class RateLimitSettingsModule {}

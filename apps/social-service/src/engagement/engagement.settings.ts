import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Injectable()
export class EngagementSettings {
  readonly enabled: boolean;
  /** New comments one user may post within `commentRateWindowMs`. */
  readonly commentRateLimit: number;
  readonly commentRateWindowMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.enabled = config.get('SOCIAL_ENGAGEMENT_ENABLED', { infer: true });
    this.commentRateLimit = config.get('SOCIAL_COMMENT_RATE_LIMIT', {
      infer: true,
    });
    this.commentRateWindowMs = config.get('SOCIAL_COMMENT_RATE_WINDOW_MS', {
      infer: true,
    });
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Injectable()
export class RecommendationSettings {
  readonly cacheTtlMs: number;
  readonly defaultLimit: number;
  readonly maxLimit: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.cacheTtlMs = config.get('RECOMMENDATION_CACHE_TTL_MS', { infer: true });
    this.defaultLimit = config.get('RECOMMENDATION_DEFAULT_LIMIT', {
      infer: true,
    });
    this.maxLimit = config.get('RECOMMENDATION_MAX_LIMIT', { infer: true });
  }
}
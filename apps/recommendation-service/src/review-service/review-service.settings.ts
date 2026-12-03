import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

@Injectable()
export class ReviewServiceSettings {
  readonly baseUrl: string;
  readonly timeoutMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.baseUrl = config
      .get('REVIEW_SERVICE_URL', { infer: true })
      .replace(/\/$/, '');
    this.timeoutMs = config.get('REVIEW_SERVICE_TIMEOUT_MS', { infer: true });
  }
}
import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { EnvironmentVariables } from '../config/env.validation.js';

/** Read-once discovery cache settings. */
@Injectable()
export class DiscoveryCacheSettings {
  /** TTL in milliseconds. 0 disables the cache. */
  readonly ttlMs: number;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    const seconds = config.get('DISCOVERY_CACHE_TTL_SECONDS', { infer: true });
    this.ttlMs = seconds * 1000;
  }
}

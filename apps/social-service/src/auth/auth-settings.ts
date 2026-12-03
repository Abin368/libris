import { createPublicKey, type KeyObject } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import {
  type EnvironmentVariables,
  normalizePemKey,
} from '../config/env.validation.js';

@Injectable()
export class AuthSettings {
  readonly jwtPublicKey: KeyObject;
  readonly jwtIssuer: string;
  readonly jwtAudience: string;

  constructor(
    @Inject(ConfigService)
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.jwtPublicKey = createPublicKey({
      key: normalizePemKey(
        config.get('JWT_ACCESS_PUBLIC_KEY', { infer: true }),
      ),
      format: 'pem',
    });
    this.jwtIssuer = config.get('JWT_ISSUER', { infer: true });
    this.jwtAudience = config.get('JWT_AUDIENCE', { infer: true });
  }
}
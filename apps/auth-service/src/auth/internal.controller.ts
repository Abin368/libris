import {
  Body,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';

import { AuthSettings } from './auth-settings.js';
import { AuthService, type AdminDirectoryEntry } from './auth.service.js';
import { readTrustedClientIp } from './client-ip.js';
import {
  type ServiceTokenRequestDto,
  type ServiceTokenResponse,
  serviceTokenRequestSchema,
} from './dto/service-token.dto.js';
import {
  InternalApiController,
  InternalClientCredentialsRoute,
  InternalServiceTokenRoute,
} from './internal-auth.decorator.js';
import { ADMINS_READ_PERMISSION } from './service-auth.constants.js';
import { ServiceClientCredentialsService } from './service-client-credentials.service.js';
import { ServiceTokenRateLimiter } from './service-token-rate-limiter.js';
import { ServiceTokenService } from './service-token.service.js';

/**
 * Internal-only Auth Service endpoints for service-to-service authentication.
 *
 * These routes must not be exposed through the API Gateway. In production they
 * must be reachable only on the private service network.
 *
 * Authorization is declared via `InternalClientCredentialsRoute` /
 * `InternalServiceTokenRoute` so a bare `@Public()` handler cannot silently
 * become unauthenticated.
 */
@InternalApiController()
export class InternalController {
  constructor(
    @Inject(AuthSettings) private readonly settings: AuthSettings,
    @Inject(ServiceClientCredentialsService)
    private readonly clients: ServiceClientCredentialsService,
    @Inject(ServiceTokenService)
    private readonly serviceTokens: ServiceTokenService,
    @Inject(ServiceTokenRateLimiter)
    private readonly tokenRateLimiter: ServiceTokenRateLimiter,
    @Inject(AuthService) private readonly authService: AuthService,
  ) {}

  /**
   * Client-credentials token endpoint. Bypasses the user JWT global guard via
   * the internal-route decorator and authenticates with configured service
   * client secrets.
   */
  @InternalClientCredentialsRoute()
  @Post('oauth/token')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  async issueServiceToken(
    @Body({ schema: serviceTokenRequestSchema }) dto: ServiceTokenRequestDto,
    @Req() request: {
      ip?: string;
      socket?: { remoteAddress?: string };
    },
  ): Promise<ServiceTokenResponse> {
    this.tokenRateLimiter.assertAllowed(readTrustedClientIp(request));

    if (!this.settings.s2sEnabled) {
      throw new ServiceUnavailableException(
        'Service authentication is not configured',
      );
    }

    const client = this.clients.authenticate(dto.client_id, dto.client_secret);
    if (client === null) {
      throw new UnauthorizedException(this.clients.invalidCredentialsMessage());
    }

    // Identity and permissions come only from trusted server configuration.
    const { token, expiresIn } = await this.serviceTokens.issue(
      client.serviceId,
      client.clientId,
      client.permissions,
    );

    return {
      access_token: token,
      token_type: 'Bearer',
      expires_in: expiresIn,
    };
  }

  /**
   * Administrator directory for authorized services. Requires a verified
   * service JWT with `admins:read`. Never accepts user JWTs.
   */
  @InternalServiceTokenRoute(ADMINS_READ_PERMISSION)
  @Get('admins')
  @Header('Cache-Control', 'no-store')
  listAdmins(): Promise<AdminDirectoryEntry[]> {
    return this.authService.listAdminDirectory();
  }
}

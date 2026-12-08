import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { AuthenticatedServiceRequest } from './authenticated-service.js';
import { REQUIRED_SERVICE_PERMISSION_KEY } from './service-permission.decorator.js';
import { ServiceTokenService } from './service-token.service.js';

const BEARER_PATTERN = /^bearer ([^\s]+)$/i;

/**
 * Dedicated guard for internal service endpoints. Verifies service JWTs with
 * the service public key and required permissions. Never accepts user JWTs.
 */
@Injectable()
export class ServiceTokenGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(ServiceTokenService)
    private readonly serviceTokens: ServiceTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermission = this.reflector.getAllAndOverride<
      string | undefined
    >(REQUIRED_SERVICE_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedServiceRequest>();
    const token = this.extractBearerToken(request);
    if (token === undefined) {
      throw this.unauthorized();
    }

    let claims;
    try {
      claims = await this.serviceTokens.verify(token);
    } catch {
      throw this.unauthorized();
    }

    if (
      requiredPermission !== undefined &&
      !claims.permissions.includes(requiredPermission)
    ) {
      throw new ForbiddenException('Insufficient permissions');
    }

    request.service = {
      id: claims.sub,
      clientId: claims.client_id,
      permissions: claims.permissions,
    };
    return true;
  }

  private extractBearerToken(
    request: AuthenticatedServiceRequest,
  ): string | undefined {
    const header = request.headers.authorization;
    if (typeof header !== 'string') {
      return undefined;
    }
    return BEARER_PATTERN.exec(header)?.[1];
  }

  private unauthorized(): UnauthorizedException {
    return new UnauthorizedException('Invalid or missing service token');
  }
}

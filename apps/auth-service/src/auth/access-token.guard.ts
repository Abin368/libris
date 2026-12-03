import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AccessTokenService } from './access-token.service.js';
import type { AuthenticatedRequest } from './authenticated-user.js';
import { IS_PUBLIC_KEY } from './public.decorator.js';

// Scheme is case-insensitive (RFC 9110); exactly one space, then a token with
// no whitespace. Whether it is a *valid* JWT is left to AccessTokenService.
const BEARER_PATTERN = /^bearer ([^\s]+)$/i;

/**
 * Registered globally: every route requires a valid access token unless it is
 * marked `@Public()`. Verification is delegated to `AccessTokenService`; the
 * guard only extracts the token and attaches the verified identity. It never
 * logs tokens or claims, and the error never says why a token was rejected.
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(AccessTokenService)
    private readonly accessTokens: AccessTokenService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean | undefined>(
      IS_PUBLIC_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (isPublic === true) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearerToken(request);
    if (token === undefined) {
      throw this.unauthorized();
    }

    let subject: unknown;
    let role: unknown;
    try {
      ({ sub: subject, role } = await this.accessTokens.verify(token));
    } catch {
      // Bad signature, wrong algorithm, expired, malformed: all the same 401.
      throw this.unauthorized();
    }
    if (typeof subject !== 'string' || subject.length === 0) {
      throw this.unauthorized();
    }

    // Identity comes only from the verified token, never from body or query.
    request.user = {
      id: subject,
      role: role === 'ADMIN' ? 'ADMIN' : 'USER',
    };
    return true;
  }

  private extractBearerToken(
    request: AuthenticatedRequest,
  ): string | undefined {
    const header = request.headers.authorization;
    if (typeof header !== 'string') {
      return undefined;
    }
    return BEARER_PATTERN.exec(header)?.[1];
  }

  private unauthorized(): UnauthorizedException {
    return new UnauthorizedException('Invalid or missing access token');
  }
}

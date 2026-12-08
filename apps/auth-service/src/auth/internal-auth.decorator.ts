import {
  applyDecorators,
  Controller,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';

import { Public } from './public.decorator.js';
import { RequireServicePermission } from './service-permission.decorator.js';
import { ServiceTokenGuard } from './service-token.guard.js';

/** Marks a controller as hosting internal-only routes. */
export const IS_INTERNAL_CONTROLLER_KEY = 'isInternalController';

/**
 * Authorization mode required on every internal handler.
 * Missing mode on an internal controller is treated as a configuration error.
 */
export const INTERNAL_AUTH_MODE_KEY = 'internalAuthMode';

export type InternalAuthMode = 'client_credentials' | 'service_token';

/**
 * Controller decorator for `/internal/*` routes. Pairs with
 * `InternalRouteGuard` so a bare `@Public()` handler cannot silently become
 * unauthenticated.
 */
export function InternalApiController(
  prefix = 'internal',
): ClassDecorator {
  return applyDecorators(
    Controller(prefix),
    SetMetadata(IS_INTERNAL_CONTROLLER_KEY, true),
  );
}

/**
 * Client-credentials internal route (token issuance). Skips the user JWT
 * global guard; the handler must authenticate via configured client secrets.
 */
export function InternalClientCredentialsRoute(): MethodDecorator {
  return applyDecorators(
    Public(),
    SetMetadata(INTERNAL_AUTH_MODE_KEY, 'client_credentials' satisfies InternalAuthMode),
  );
}

/**
 * Service-JWT internal route. Skips the user JWT global guard and enforces
 * `ServiceTokenGuard` plus the required service permission.
 */
export function InternalServiceTokenRoute(
  permission: string,
): MethodDecorator {
  return applyDecorators(
    Public(),
    UseGuards(ServiceTokenGuard),
    RequireServicePermission(permission),
    SetMetadata(INTERNAL_AUTH_MODE_KEY, 'service_token' satisfies InternalAuthMode),
  );
}

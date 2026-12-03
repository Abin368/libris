import { SetMetadata } from '@nestjs/common';

import type { UserRole } from './user-role.js';

export const ROLES_KEY = 'roles';

/**
 * Restricts a route to callers whose verified access token carries one of the
 * listed roles. Used with the global `RolesGuard`.
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

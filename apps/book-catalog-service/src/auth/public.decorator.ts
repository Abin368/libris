import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route handler (or a whole controller) out of the global
 * `AccessTokenGuard`. Every route is protected unless it carries this.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

import { Module } from '@nestjs/common';

import { AdminDirectoryClient } from './admin-directory.client.js';
import { ServiceAuthClient } from './service-auth.client.js';
import { ServiceTokenSettings } from './service-token.settings.js';

/**
 * Reusable S2S authentication infrastructure for Auth Service client-credentials
 * tokens and the protected administrator directory.
 */
@Module({
  providers: [ServiceTokenSettings, ServiceAuthClient, AdminDirectoryClient],
  exports: [ServiceTokenSettings, ServiceAuthClient, AdminDirectoryClient],
})
export class ServiceAuthModule {}

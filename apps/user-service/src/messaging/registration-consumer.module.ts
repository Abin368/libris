import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module.js';
import { ProfilesModule } from '../profiles/profiles.module.js';
import { ProfileProvisioningService } from './profile-provisioning.service.js';
import { RegistrationConsumerService } from './registration-consumer.service.js';
import { RegistrationConsumerSettings } from './registration-consumer.settings.js';

/**
 * Auth `UserRegistered.v1` consumer. The service starts itself from
 * `onModuleInit` only when `PROFILE_PROVISIONING_CONSUMER_ENABLED` is true.
 *
 * `ProfileProvisioningService` injects `PrismaService` directly. `PrismaModule`
 * is not global, so this module imports it the same way other User Service
 * feature modules do. Nest keeps `PrismaService` a singleton, so this does not
 * create a second Prisma client.
 */
@Module({
  imports: [PrismaModule, ProfilesModule],
  providers: [
    RegistrationConsumerSettings,
    ProfileProvisioningService,
    RegistrationConsumerService,
  ],
})
export class RegistrationConsumerModule {}
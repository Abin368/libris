import { Module } from '@nestjs/common';

import { ProfilesModule } from '../profiles/profiles.module.js';
import { ProfileProvisioningService } from './profile-provisioning.service.js';
import { RegistrationConsumerService } from './registration-consumer.service.js';
import { RegistrationConsumerSettings } from './registration-consumer.settings.js';

@Module({
  imports: [ProfilesModule],
  providers: [
    RegistrationConsumerSettings,
    ProfileProvisioningService,
    RegistrationConsumerService,
  ],
})
export class RegistrationConsumerModule {}
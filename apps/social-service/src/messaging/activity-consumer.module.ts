import { Module } from '@nestjs/common';

import { SocialModule } from '../social/social.module.js';
import { ActivityConsumerService } from './activity-consumer.service.js';
import { ActivityConsumerSettings } from './activity-consumer.settings.js';

@Module({
  imports: [SocialModule],
  providers: [ActivityConsumerSettings, ActivityConsumerService],
})
export class ActivityConsumerModule {}
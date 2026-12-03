import { Module } from '@nestjs/common';

import { UserServiceClient } from './user-service.client.js';
import { USER_SERVICE_FETCH } from './user-service.fetch.js';
import { UserServiceSettings } from './user-service.settings.js';

@Module({
  providers: [
    UserServiceSettings,
    UserServiceClient,
    { provide: USER_SERVICE_FETCH, useValue: fetch },
  ],
  exports: [UserServiceClient],
})
export class UserServiceModule {}
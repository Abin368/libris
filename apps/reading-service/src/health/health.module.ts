import { Module } from '@nestjs/common';

import { HealthController } from './health.controller.js';

/** Liveness route. Registered on its own so AppModule stays a composition root. */
@Module({
  controllers: [HealthController],
})
export class HealthModule {}

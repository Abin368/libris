import { Controller, Get } from '@nestjs/common';

import { Public } from '../auth/public.decorator.js';

export interface HealthStatus {
  status: 'ok';
  service: 'book-catalog-service';
}

/**
 * Liveness endpoint. Explicitly `@Public()` because every other route sits
 * behind the global access-token guard. It only reports that the process is
 * serving requests: it does not touch the database and exposes no
 * configuration or infrastructure details.
 */
@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check(): HealthStatus {
    return { status: 'ok', service: 'book-catalog-service' };
  }
}

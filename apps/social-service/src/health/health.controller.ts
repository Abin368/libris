import { Controller, Get } from '@nestjs/common';

import { Public } from '../auth/public.decorator.js';

export interface HealthStatus {
  status: 'ok';
  service: 'social-service';
}

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  check(): HealthStatus {
    return { status: 'ok', service: 'social-service' };
  }
}
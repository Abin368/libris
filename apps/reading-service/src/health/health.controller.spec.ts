import { describe, expect, it } from 'vitest';

import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it('returns an ok status for the reading service', () => {
    const controller = new HealthController();
    expect(controller.check()).toEqual({
      status: 'ok',
      service: 'reading-service',
    });
  });
});

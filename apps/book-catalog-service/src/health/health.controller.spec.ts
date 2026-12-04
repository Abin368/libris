import { Test } from '@nestjs/testing';

import { IS_PUBLIC_KEY } from '../auth/public.decorator.js';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  it(
    'reports that the service is running',
    async () => {
      const moduleRef = await Test.createTestingModule({
        controllers: [HealthController],
      }).compile();

      expect(moduleRef.get(HealthController).check()).toEqual({
        status: 'ok',
        service: 'book-catalog-service',
      });
    },
    15_000,
  );

  it('is public: it opts out of the global access-token guard', () => {
    const handler = Object.getOwnPropertyDescriptor(
      HealthController.prototype,
      'check',
    )?.value as () => unknown;

    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
  });
});

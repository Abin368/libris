import type { ExecutionContext } from '@nestjs/common';

import { getAuthRateLimitRoute } from '../rate-limit/auth-rate-limit.decorator.js';
import { SocialProxyController } from './social-proxy.controller.js';

function routeOf(handler: keyof SocialProxyController) {
  const context = {
    getHandler: () => SocialProxyController.prototype[handler],
  } as unknown as ExecutionContext;
  return getAuthRateLimitRoute(context);
}

describe('SocialProxyController rate-limit policies', () => {
  it('limits the public activity-list read', () => {
    expect(routeOf('userActivities')).toBe('socialActivityRead');
  });

  it.each([
    'likeActivity',
    'unlikeActivity',
    'addActivityComment',
    'editActivityComment',
    'deleteActivityComment',
  ] as const)('limits the engagement write %s', (handler) => {
    expect(routeOf(handler)).toBe('socialEngagement');
  });
});

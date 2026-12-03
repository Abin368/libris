import { RecommendationsController } from './recommendations.controller.js';
import { RecommendationsService } from './recommendations.service.js';

describe('RecommendationsController', () => {
  const service = {
    forMe: vi.fn(),
    discover: vi.fn(),
    popular: vi.fn(),
    similar: vi.fn(),
    refresh: vi.fn(),
  };

  const controller = new RecommendationsController(
    service as unknown as RecommendationsService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('delegates GET /for-me to the service', async () => {
    service.forMe.mockResolvedValue({ items: [], total: 0, cacheHit: false });
    await controller.forMe({ id: 'u1' }, {}, 'Bearer abc');
    expect(service.forMe).toHaveBeenCalledWith(
      'u1',
      'Bearer abc',
      undefined,
      undefined,
      undefined,
    );
  });
});

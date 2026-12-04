import { TtlCache } from './discovery-cache.js';

describe('TtlCache', () => {
  it('returns undefined for a miss', () => {
    const cache = new TtlCache<string>(60_000);
    expect(cache.get('missing')).toBeUndefined();
  });

  it('returns a stored value before expiry', () => {
    const cache = new TtlCache<string>(60_000);
    cache.set('k', 'v');
    expect(cache.get('k')).toBe('v');
  });

  it('expires entries after ttl', () => {
    vi.useFakeTimers();
    const cache = new TtlCache<string>(1_000);
    cache.set('k', 'v');
    vi.advanceTimersByTime(1_001);
    expect(cache.get('k')).toBeUndefined();
    vi.useRealTimers();
  });

  it('does not store when ttl is zero', () => {
    const cache = new TtlCache<string>(0);
    cache.set('k', 'v');
    expect(cache.get('k')).toBeUndefined();
  });
});

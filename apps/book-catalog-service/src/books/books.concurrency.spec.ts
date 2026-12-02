import { mapWithConcurrency } from './books.concurrency.js';

describe('mapWithConcurrency', () => {
  it('preserves order with a concurrency limit', async () => {
    const inFlight: number[] = [];
    let peak = 0;

    const results = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (n) => {
      inFlight.push(n);
      peak = Math.max(peak, inFlight.length);
      await new Promise((resolve) => setTimeout(resolve, 5));
      inFlight.splice(inFlight.indexOf(n), 1);
      return n * 10;
    });

    expect(results).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('returns an empty array for an empty input', async () => {
    expect(await mapWithConcurrency([], 3, async (n) => n)).toEqual([]);
  });
});

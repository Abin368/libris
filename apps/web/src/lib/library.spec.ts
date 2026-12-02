import { describe, expect, it } from 'vitest';

import { progressPercent } from '@/lib/library';

describe('progressPercent', () => {
  it('returns null when total pages are unknown', () => {
    expect(progressPercent(10, null)).toBeNull();
    expect(progressPercent(10, 0)).toBeNull();
  });

  it('clamps percentage between 0 and 100', () => {
    expect(progressPercent(25, 100)).toBe(25);
    expect(progressPercent(0, 100)).toBe(0);
    expect(progressPercent(150, 100)).toBe(100);
  });
});

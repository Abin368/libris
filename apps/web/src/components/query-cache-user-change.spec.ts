import { describe, expect, it } from 'vitest';

import { shouldClearQueryCacheOnUserChange } from '@/components/query-cache-user-change';

describe('shouldClearQueryCacheOnUserChange', () => {
  it('does not clear on the initial effect seed', () => {
    expect(shouldClearQueryCacheOnUserChange(undefined, null)).toBe(false);
    expect(shouldClearQueryCacheOnUserChange(undefined, 'user-1')).toBe(false);
  });

  it('does not clear on bootstrap/login null → userId (loading-state regression)', () => {
    expect(shouldClearQueryCacheOnUserChange(null, 'user-1')).toBe(false);
  });

  it('clears on logout userId → null', () => {
    expect(shouldClearQueryCacheOnUserChange('user-1', null)).toBe(true);
  });

  it('clears on account switch', () => {
    expect(shouldClearQueryCacheOnUserChange('user-1', 'user-2')).toBe(true);
  });

  it('does not clear when the user id is unchanged', () => {
    expect(shouldClearQueryCacheOnUserChange('user-1', 'user-1')).toBe(false);
    expect(shouldClearQueryCacheOnUserChange(null, null)).toBe(false);
  });
});

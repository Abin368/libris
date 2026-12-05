import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  resetAuthBootstrapLatchForTests,
  useAuthStore,
} from '@/stores/auth-store';

describe('auth-store bootstrap dedupe', () => {
  beforeEach(() => {
    resetAuthBootstrapLatchForTests();
    useAuthStore.setState({
      accessToken: null,
      userId: null,
      role: null,
      bootstrapped: false,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    resetAuthBootstrapLatchForTests();
  });

  it('shares one refresh request across concurrent bootstrap callers', async () => {
    let refreshCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        refreshCalls += 1;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return new Response(
          JSON.stringify({
            accessToken: 'access.jwt',
            user: { id: 'user-1', role: 'USER' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );

    await Promise.all([
      useAuthStore.getState().bootstrap(),
      useAuthStore.getState().bootstrap(),
      useAuthStore.getState().bootstrap(),
    ]);

    expect(refreshCalls).toBe(1);
    expect(useAuthStore.getState()).toMatchObject({
      accessToken: 'access.jwt',
      userId: 'user-1',
      role: 'USER',
      bootstrapped: true,
    });
  });
});

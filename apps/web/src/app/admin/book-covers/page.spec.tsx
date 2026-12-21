import { describe, expect, it, vi } from 'vitest';

const redirectMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  redirect: redirectMock,
}));

import LegacyAdminBookCoversRedirect from '@/app/admin/book-covers/page';

describe('LegacyAdminBookCoversRedirect', () => {
  it('redirects the legacy route to the cover catalog', () => {
    LegacyAdminBookCoversRedirect();

    expect(redirectMock).toHaveBeenCalledTimes(1);
    expect(redirectMock).toHaveBeenCalledWith('/admin/catalog/covers');
  });
});

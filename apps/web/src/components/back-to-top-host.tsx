'use client';

import { usePathname } from 'next/navigation';

import { BackToTop } from '@/components/back-to-top';
import { useAuthStore } from '@/stores/auth-store';

/**
 * Single mount point for the floating back-to-top control on long scroll
 * surfaces. Keeps exactly one instance across client-side navigations.
 */
export function BackToTopHost() {
  const pathname = usePathname();
  const accessToken = useAuthStore((state) => state.accessToken);

  const onDiscoveryHome = pathname === '/' && Boolean(accessToken);
  const onCategoryPage = pathname.startsWith('/discover/');
  const onLibraryPage =
    pathname === '/library' || pathname.startsWith('/library/');

  if (!onDiscoveryHome && !onCategoryPage && !onLibraryPage) {
    return null;
  }

  return <BackToTop />;
}

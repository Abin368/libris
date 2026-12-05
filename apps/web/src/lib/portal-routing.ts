import type { UserRole } from '@/lib/types';

export const PUBLIC_AUTH_PATHS = new Set([
  '/login',
  '/register',
  '/forgot-password',
  '/oauth/callback',
]);

export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function isPublicAuthPath(pathname: string): boolean {
  return PUBLIC_AUTH_PATHS.has(pathname);
}

/**
 * Destination after a successful authentication, based on verified role.
 * Administrators never land on user-only routes (including onboarding).
 */
export function postAuthDestination(
  role: UserRole | null | undefined,
  completedOnboarding: boolean,
): string {
  if (role === 'ADMIN') {
    return '/admin';
  }
  return completedOnboarding ? '/' : '/onboarding/genres';
}

export interface PortalRoutingInput {
  pathname: string;
  accessToken: string | null;
  role: UserRole | null;
  completedOnboarding: boolean;
}

/**
 * Returns a pathname to `router.replace`, or `null` when the current path is
 * already correct for the session. OAuth callback manages its own redirects.
 */
export function resolvePortalRedirect({
  pathname,
  accessToken,
  role,
  completedOnboarding,
}: PortalRoutingInput): string | null {
  // Callback page bootstraps the session and chooses the portal itself.
  if (pathname === '/oauth/callback') {
    return null;
  }

  const publicAuth = isPublicAuthPath(pathname);
  const landing = pathname === '/';
  const publicPath = publicAuth || landing;
  const adminPath = isAdminPath(pathname);

  if (!accessToken) {
    return publicPath ? null : '/login';
  }

  // Token present but role not yet attached — wait; do not guess a portal.
  if (role === null) {
    return null;
  }

  if (role === 'ADMIN') {
    return adminPath ? null : '/admin';
  }

  // USER
  if (adminPath) {
    return postAuthDestination('USER', completedOnboarding);
  }

  if (publicAuth) {
    return postAuthDestination(role, completedOnboarding);
  }

  if (!completedOnboarding && pathname !== '/onboarding/genres') {
    return '/onboarding/genres';
  }

  return null;
}

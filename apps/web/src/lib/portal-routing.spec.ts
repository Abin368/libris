import { describe, expect, it } from 'vitest';

import {
  isAdminPath,
  postAuthDestination,
  resolvePortalRedirect,
} from '@/lib/portal-routing';

describe('portal-routing', () => {
  describe('isAdminPath', () => {
    it('matches /admin and nested admin routes only', () => {
      expect(isAdminPath('/admin')).toBe(true);
      expect(isAdminPath('/admin/catalog/covers')).toBe(true);
      expect(isAdminPath('/administrator')).toBe(false);
      expect(isAdminPath('/library')).toBe(false);
    });
  });

  describe('postAuthDestination', () => {
    it('sends administrators to /admin regardless of onboarding', () => {
      expect(postAuthDestination('ADMIN', false)).toBe('/admin');
      expect(postAuthDestination('ADMIN', true)).toBe('/admin');
    });

    it('sends users to home or onboarding', () => {
      expect(postAuthDestination('USER', true)).toBe('/');
      expect(postAuthDestination('USER', false)).toBe('/onboarding/genres');
    });
  });

  describe('resolvePortalRedirect', () => {
    it('sends unauthenticated visitors from /admin to /login', () => {
      expect(
        resolvePortalRedirect({
          pathname: '/admin',
          accessToken: null,
          role: null,
          completedOnboarding: true,
        }),
      ).toBe('/login');
    });

    it('sends ADMIN from / and user routes to /admin', () => {
      for (const pathname of ['/', '/library', '/discover/fantasy', '/login']) {
        expect(
          resolvePortalRedirect({
            pathname,
            accessToken: 'token',
            role: 'ADMIN',
            completedOnboarding: false,
          }),
        ).toBe('/admin');
      }
    });

    it('keeps ADMIN on admin routes', () => {
      expect(
        resolvePortalRedirect({
          pathname: '/admin/catalog/covers',
          accessToken: 'token',
          role: 'ADMIN',
          completedOnboarding: false,
        }),
      ).toBeNull();
    });

    it('sends USER away from /admin to the user portal', () => {
      expect(
        resolvePortalRedirect({
          pathname: '/admin',
          accessToken: 'token',
          role: 'USER',
          completedOnboarding: true,
        }),
      ).toBe('/');
      expect(
        resolvePortalRedirect({
          pathname: '/admin/admins',
          accessToken: 'token',
          role: 'USER',
          completedOnboarding: false,
        }),
      ).toBe('/onboarding/genres');
    });

    it('preserves USER onboarding redirects and leaves oauth callback alone', () => {
      expect(
        resolvePortalRedirect({
          pathname: '/library',
          accessToken: 'token',
          role: 'USER',
          completedOnboarding: false,
        }),
      ).toBe('/onboarding/genres');
      expect(
        resolvePortalRedirect({
          pathname: '/oauth/callback',
          accessToken: 'token',
          role: 'ADMIN',
          completedOnboarding: true,
        }),
      ).toBeNull();
    });
  });
});

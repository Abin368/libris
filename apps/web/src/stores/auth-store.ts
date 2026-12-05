'use client';

import { create } from 'zustand';

import { api, bindAuthTokenAccessors } from '@/lib/api-client';
import type { UserRole } from '@/lib/types';

interface AuthState {
  accessToken: string | null;
  userId: string | null;
  role: UserRole | null;
  bootstrapped: boolean;
  setAccessToken: (token: string | null) => void;
  setSessionUser: (userId: string, role: UserRole) => void;
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  completeRegistration: (challengeId: string, otp: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => {
  bindAuthTokenAccessors(
    () => get().accessToken,
    (token) =>
      set({
        accessToken: token,
        userId: token ? get().userId : null,
        role: token ? get().role : null,
      }),
  );

  return {
    accessToken: null,
    userId: null,
    role: null,
    bootstrapped: false,

    setAccessToken(token) {
      set({ accessToken: token });
    },

    setSessionUser(userId, role) {
      set({ userId, role, bootstrapped: true });
    },

    async bootstrap() {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 8000);
      try {
        const refreshed = await fetch('/api/auth/refresh', {
          method: 'POST',
          credentials: 'include',
          signal: controller.signal,
        });
        if (!refreshed.ok) {
          set({
            accessToken: null,
            userId: null,
            role: null,
            bootstrapped: true,
          });
          return;
        }
        const body = (await refreshed.json()) as {
          accessToken: string;
          user: { id: string; role: UserRole };
        };
        set({
          accessToken: body.accessToken,
          userId: body.user.id,
          role: body.user.role,
          bootstrapped: true,
        });
      } catch {
        set({
          accessToken: null,
          userId: null,
          role: null,
          bootstrapped: true,
        });
      } finally {
        window.clearTimeout(timeout);
      }
    },

    async login(email, password) {
      const session = await api.login(email, password);
      set({ userId: session.user.id, role: session.user.role });
    },

    async completeRegistration(challengeId, otp) {
      const session = await api.verifyRegistration(challengeId, otp);
      set({ userId: session.user.id, role: session.user.role });
    },

    async logout() {
      await api.logout();
      set({ accessToken: null, userId: null, role: null });
    },
  };
});

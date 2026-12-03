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
  bootstrap: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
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
        };
        set({ accessToken: body.accessToken });
        const me = await api.me();
        set({ userId: me.id, role: me.role, bootstrapped: true });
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
      await api.login(email, password);
      const me = await api.me();
      set({ userId: me.id, role: me.role });
    },

    async register(email, password) {
      await api.register(email, password);
      await get().login(email, password);
    },

    async logout() {
      await api.logout();
      set({ accessToken: null, userId: null, role: null });
    },
  };
});

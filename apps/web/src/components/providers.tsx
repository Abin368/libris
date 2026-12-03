'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { shouldClearQueryCacheOnUserChange } from '@/components/query-cache-user-change';
import { useAuthStore } from '@/stores/auth-store';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const bootstrap = useAuthStore((state) => state.bootstrap);
  const userId = useAuthStore((state) => state.userId);
  const previousUserId = useRef<string | null | undefined>(undefined);
  const hydrateGenres = useGenrePreferencesStore((state) => state.hydrate);
  const syncPreferencesFromServer = useGenrePreferencesStore(
    (state) => state.syncPreferencesFromServer,
  );

  useEffect(() => {
    hydrateGenres();
    void (async () => {
      await bootstrap();
      if (useAuthStore.getState().accessToken) {
        await syncPreferencesFromServer();
      }
    })();
  }, [bootstrap, hydrateGenres, syncPreferencesFromServer]);

  useEffect(() => {
    if (previousUserId.current === undefined) {
      previousUserId.current = userId;
      return;
    }
    if (previousUserId.current !== userId) {
      if (shouldClearQueryCacheOnUserChange(previousUserId.current, userId)) {
        queryClient.clear();
      }
      previousUserId.current = userId;
    }
  }, [queryClient, userId]);

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

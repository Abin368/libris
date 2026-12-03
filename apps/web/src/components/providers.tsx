'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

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

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

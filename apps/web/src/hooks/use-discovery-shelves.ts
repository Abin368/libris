'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useDiscoveryInteraction } from '@/hooks/use-discovery-interaction';
import { api } from '@/lib/api-client';
import {
  bumpDiscoveryRotation,
  DISCOVERY_ROTATION_INTERVAL_MS,
  getOrCreateDiscoverySession,
  readRecentDiscoveryVolumeIds,
  rememberDiscoveryVolumeIds,
  type DiscoverySessionState,
} from '@/lib/discovery-session';
import type { BookDiscoveryResponse } from '@/lib/types';
import { useAuthStore } from '@/stores/auth-store';

export const discoveryShelfKeys = {
  all: ['discovery'] as const,
  shelves: (genres: string, seed: string, rotation: number) =>
    [...discoveryShelfKeys.all, genres, seed, rotation] as const,
};

function collectVolumeIds(response: BookDiscoveryResponse): string[] {
  const ids: string[] = [];
  for (const section of response.sections) {
    for (const book of section.books) {
      ids.push(book.providerVolumeId);
    }
  }
  return ids;
}

/**
 * Homepage discovery shelves with session-based variety and a 2-minute
 * background rotation that defers while the user scrolls or engages a card.
 * Recommendations / For You are intentionally not included here.
 */
export function useDiscoveryShelves(genresQuery?: string) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const { isInteracting, isInteractingRef } = useDiscoveryInteraction();
  const [session, setSession] = useState<DiscoverySessionState>(() =>
    getOrCreateDiscoverySession(),
  );
  const deferredBumpRef = useRef(false);
  const loadMoreBusyRef = useRef(false);
  const genresKey = genresQuery ?? 'default';

  const query = useQuery({
    queryKey: discoveryShelfKeys.shelves(
      genresKey,
      session.seed,
      session.rotation,
    ),
    queryFn: () =>
      api.discovery({
        genres: genresQuery,
        sessionSeed: session.seed,
        rotation: session.rotation,
        excludeVolumeIds: readRecentDiscoveryVolumeIds(),
      }),
    enabled: Boolean(accessToken),
    placeholderData: keepPreviousData,
    staleTime: DISCOVERY_ROTATION_INTERVAL_MS,
  });

  useEffect(() => {
    if (!query.data) {
      return;
    }
    rememberDiscoveryVolumeIds(collectVolumeIds(query.data));
  }, [query.data]);

  const hasShelves = Boolean(query.data);

  useEffect(() => {
    // Start the rotation clock only after the first shelves payload lands so a
    // slow first paint cannot burn through session rotations.
    if (!accessToken || !hasShelves) {
      return;
    }

    const timer = window.setInterval(() => {
      if (isInteractingRef.current || loadMoreBusyRef.current) {
        deferredBumpRef.current = true;
        return;
      }
      deferredBumpRef.current = false;
      setSession((current) => bumpDiscoveryRotation(current));
    }, DISCOVERY_ROTATION_INTERVAL_MS);

    return () => window.clearInterval(timer);
    // isInteractingRef is a stable mutable ref from the interaction provider.
  }, [accessToken, hasShelves, isInteractingRef]);

  useEffect(() => {
    if (!deferredBumpRef.current) {
      return;
    }
    if (isInteracting || loadMoreBusyRef.current) {
      return;
    }
    deferredBumpRef.current = false;
    setSession((current) => bumpDiscoveryRotation(current));
  }, [isInteracting]);

  return {
    ...query,
    session,
    isRefreshing: query.isFetching && !query.isLoading && Boolean(query.data),
    /** Reserved for callers that gate rotation around View More / load-more. */
    setLoadMoreBusy: (busy: boolean) => {
      loadMoreBusyRef.current = busy;
    },
  };
}

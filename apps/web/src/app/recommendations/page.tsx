'use client';

import { useRef } from 'react';

import { RecommendationItemCard } from '@/components/recommendation-item-card';
import { SiteHeader } from '@/components/site-header';
import { usePaginatedRecommendations } from '@/hooks/use-paginated-recommendations';
import {
  useRecommendationsDiscover,
  useRecommendationsForMe,
  useRecommendationsPopular,
} from '@/hooks/use-recommendations';
import { ApiError } from '@/lib/api-client';
import {
  recommendationDedupeKey,
  type RecommendationItem,
} from '@/lib/recommendations';
import { useGenrePreferencesStore } from '@/stores/genre-preferences-store';

const PAGE_SIZE = 12;

export default function RecommendationsPage() {
  const genreFilter = useGenrePreferencesStore((state) => state.genres[0]);
  const globalSeen = useRef(new Set<string>());

  const forMe = usePaginatedRecommendations(
    useRecommendationsForMe,
    genreFilter,
    PAGE_SIZE,
  );
  const discover = usePaginatedRecommendations(
    useRecommendationsDiscover,
    genreFilter,
    PAGE_SIZE,
  );
  const popular = usePaginatedRecommendations(
    useRecommendationsPopular,
    genreFilter,
    PAGE_SIZE,
  );

  const forMeVisible = takeUnique(forMe.items, globalSeen.current);
  const discoverVisible = takeUnique(discover.items, globalSeen.current);
  const popularVisible = takeUnique(popular.items, globalSeen.current);

  const coldStart = forMe.query.data?.coldStart ?? false;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
      <SiteHeader greeting="Picks tuned to your Libris activity" />

      <section className="space-y-2">
        <h1 className="font-display text-3xl text-ink">For you</h1>
        <p className="text-sm text-ink/65">
          Recommendations from your library, ratings, and interests.
        </p>
        {coldStart ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            We are still learning your taste — explore Discover and Popular
            while your personalised list warms up.
          </p>
        ) : null}
      </section>

      <RecommendationShelfSection
        title="Personalised"
        description="Based on what you read and rate."
        items={forMeVisible}
        shelf={forMe}
      />

      <RecommendationShelfSection
        title="Discover"
        description="Fresh titles aligned with your genres."
        items={discoverVisible}
        shelf={discover}
      />

      <RecommendationShelfSection
        title="Popular"
        description="Trending picks among Libris readers."
        items={popularVisible}
        shelf={popular}
      />
    </main>
  );
}

function takeUnique(
  items: RecommendationItem[],
  seen: Set<string>,
): RecommendationItem[] {
  const visible: RecommendationItem[] = [];
  for (const item of items) {
    const key = recommendationDedupeKey(item);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    visible.push(item);
  }
  return visible;
}

type ShelfBundle = ReturnType<typeof usePaginatedRecommendations>;

function RecommendationShelfSection({
  title,
  description,
  items,
  shelf,
}: {
  title: string;
  description: string;
  items: RecommendationItem[];
  shelf: ShelfBundle;
}) {
  const { query, offset, setOffset } = shelf;
  const total = query.data?.total ?? 0;
  const loadedCount = shelf.items.length;
  const canLoadMore = loadedCount < total;
  const loadingMore = query.isFetching && offset > 0;

  function retry() {
    setOffset(0);
    void query.refetch();
  }

  return (
    <section className="space-y-3">
      <div>
        <h2 className="font-display text-2xl text-ink">{title}</h2>
        <p className="text-sm text-ink/60">{description}</p>
      </div>

      {query.isLoading && offset === 0 ? (
        <div className="flex gap-4 overflow-hidden">
          {Array.from({ length: 5 }).map((_, index) => (
            <div
              key={index}
              className="h-56 w-36 shrink-0 animate-pulse rounded-md bg-ink/10"
            />
          ))}
        </div>
      ) : null}

      {query.isError && offset === 0 ? (
        <ErrorPanel
          message={
            query.error instanceof ApiError
              ? query.error.message
              : 'Could not load recommendations'
          }
          onRetry={retry}
        />
      ) : null}

      {query.isSuccess && items.length === 0 ? (
        <p className="text-sm text-ink/55">Nothing to show in this section yet.</p>
      ) : null}

      {items.length > 0 ? (
        <div className="-mx-1 flex gap-4 overflow-x-auto px-1 pb-2">
          {items.map((item) => (
            <RecommendationItemCard key={item.id} item={item} />
          ))}
        </div>
      ) : null}

      {canLoadMore && query.isSuccess ? (
        <button
          type="button"
          disabled={query.isFetching}
          onClick={() => setOffset((value) => value + PAGE_SIZE)}
          className="rounded-md border border-ink/15 px-3 py-1.5 text-sm disabled:opacity-40"
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
    </section>
  );
}

function ErrorPanel({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 font-medium underline underline-offset-2"
      >
        Retry
      </button>
    </div>
  );
}
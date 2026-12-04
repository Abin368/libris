'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import { BookCard } from '@/components/book-card';
import { BookPageLoader } from '@/components/book-page-loader';
import { PageBackButton } from '@/components/page-back-button';
import { SiteHeader } from '@/components/site-header';
import { useInfiniteBookSearch } from '@/hooks/use-infinite-book-search';
import { ApiError } from '@/lib/api-client';
import {
  DISCOVERY_CATEGORY_PAGE_SIZE,
  resolveDiscoveryCategory,
} from '@/lib/discovery-categories';
import { useAuthStore } from '@/stores/auth-store';

export default function DiscoverCategoryPage() {
  const params = useParams<{ category: string }>();
  const accessToken = useAuthStore((state) => state.accessToken);
  const categoryParam = Array.isArray(params.category)
    ? params.category[0]
    : params.category;
  const category = resolveDiscoveryCategory(categoryParam);

  const search = useInfiniteBookSearch(
    category?.query,
    DISCOVERY_CATEGORY_PAGE_SIZE,
    {
      orderBy: category?.orderBy,
      rankBy: category?.rankBy,
      categoryId: category?.id,
    },
  );
  const showPublishedDates = category?.id === 'latest-releases';

  if (!accessToken) {
    return (
      <main className="page-shell-wide">
        <SiteHeader />
        <p className="state-muted">
          Sign in to browse more books in this category.{' '}
          <Link href="/login" className="text-accent underline underline-offset-2">
            Log in
          </Link>
        </p>
      </main>
    );
  }

  if (!category) {
    return (
      <main className="page-shell-wide">
        <SiteHeader greeting="Category not found" />
        <div className="space-y-3">
          <h1 className="font-display text-4xl text-ink">Unknown category</h1>
          <p className="state-muted">
            That discovery shelf is not available. Pick a category from Discover.
          </p>
          <Link href="/" className="nav-link text-accent">
            Back to Discover
          </Link>
        </div>
      </main>
    );
  }

  const showEmpty =
    !search.isInitialLoading &&
    !search.isError &&
    search.books.length === 0;

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting={`Browsing ${category.title}`} />

      <section className="space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-2 sm:gap-3">
              <PageBackButton
                fallbackHref="/"
                label="Go back to previous page"
              />
              <p className="min-w-0 truncate text-sm text-secondary">
                <Link href="/" className="nav-link">
                  Discover
                </Link>
                <span aria-hidden="true"> / </span>
                <span className="text-ink">{category.title}</span>
              </p>
            </div>
            <h1 className="mt-2 font-display text-3xl text-ink sm:text-4xl">
              {category.title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-secondary sm:text-base">
              {category.description ??
                `More books from Google Books for this shelf. Results load in batches of ${DISCOVERY_CATEGORY_PAGE_SIZE}.`}
            </p>
          </div>
        </div>

        {search.isInitialLoading ? (
          <BookPageLoader
            message="Finding your next read..."
            size="full"
          />
        ) : null}

        {search.isError ? (
          <div className="state-panel-error">
            <p>
              {search.error instanceof ApiError
                ? search.error.message
                : 'Could not load books for this category'}
            </p>
            <button
              type="button"
              onClick={() => void search.refetch()}
              className="mt-2 font-semibold text-accent underline underline-offset-2 hover:text-accent-hover"
            >
              Retry
            </button>
          </div>
        ) : null}

        {showEmpty ? (
          <p className="state-muted">
            No books are available in {category.title} right now. Try again later
            or browse another shelf from Discover.
          </p>
        ) : null}

        {search.books.length > 0 ? (
          <>
            <div className="book-discovery-grid">
              {search.books.map((book) => (
                <BookCard
                  key={book.providerVolumeId}
                  book={book}
                  showPublishedDate={showPublishedDates}
                />
              ))}
            </div>

            <div className="flex flex-col items-center gap-3 pt-2">
              {search.hasNextPage ? (
                <button
                  type="button"
                  onClick={() => void search.fetchMore()}
                  disabled={!search.canFetchMore}
                  className="btn-secondary w-full max-w-sm sm:w-auto sm:min-w-[12rem]"
                >
                  {search.isFetchingMore
                    ? 'Fetching more…'
                    : 'Fetch More Books'}
                </button>
              ) : (
                <p className="state-muted text-sm">
                  {search.totalItems > 0
                    ? 'You have reached the end of available results for this category.'
                    : null}
                </p>
              )}
              {search.isFetchingMore ? (
                <p className="state-muted text-sm" role="status">
                  Loading next batch…
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </section>
    </main>
  );
}

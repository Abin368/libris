'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';

import { BookDetailView } from '@/components/book-detail-view';
import { BookPageLoader } from '@/components/book-page-loader';
import { SiteHeader } from '@/components/site-header';
import { api, ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function StoredBookDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(params.id);
  const accessToken = useAuthStore((state) => state.accessToken);
  const looksLikeUuid = UUID_RE.test(id);

  const query = useQuery({
    queryKey: ['stored-book', id],
    queryFn: () => api.storedBook(id),
    enabled: Boolean(accessToken && looksLikeUuid),
  });

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Book details" />

      {!looksLikeUuid ? (
        <div className="state-panel-warning">
          This route expects a Libris book UUID. Provider volumes live under{' '}
          <code>/books/provider/google-books/[volumeId]</code>.
        </div>
      ) : null}
      {looksLikeUuid && query.isLoading ? (
        <BookPageLoader
          message="Turning to your next chapter..."
          size="full"
        />
      ) : null}
      {looksLikeUuid && query.isError ? (
        <div className="state-panel-error">
          <p>
            {query.error instanceof ApiError
              ? query.error.message
              : 'Could not load this Libris book'}
          </p>
          <button
            type="button"
            className="mt-2 underline"
            onClick={() => void query.refetch()}
          >
            Retry
          </button>
        </div>
      ) : null}
      {query.data ? <BookDetailView book={query.data} /> : null}
    </main>
  );
}

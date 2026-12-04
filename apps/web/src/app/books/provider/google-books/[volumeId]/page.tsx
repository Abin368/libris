'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';

import { BookDetailView } from '@/components/book-detail-view';
import { BookPageLoader } from '@/components/book-page-loader';
import { SiteHeader } from '@/components/site-header';
import { api, ApiError } from '@/lib/api-client';
import { useAuthStore } from '@/stores/auth-store';

export default function ProviderBookDetailPage() {
  const params = useParams<{ volumeId: string }>();
  const volumeId = decodeURIComponent(params.volumeId);
  const accessToken = useAuthStore((state) => state.accessToken);

  const query = useQuery({
    queryKey: ['provider-book', volumeId],
    queryFn: () => api.providerBook(volumeId),
    enabled: Boolean(accessToken && volumeId),
  });

  return (
    <main className="page-shell-wide">
      <SiteHeader greeting="Book details" />

      {query.isLoading ? (
        <BookPageLoader
          message="Finding your next read..."
          size="full"
        />
      ) : null}
      {query.isError ? (
        <div className="state-panel-error">
          <p>
            {query.error instanceof ApiError
              ? query.error.message
              : 'Could not load this Google Books volume'}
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

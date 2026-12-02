'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';

import { BookDetailView } from '@/components/book-detail-view';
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
    <main className="mx-auto min-h-screen w-full max-w-6xl px-4 py-8 sm:px-6">
      {query.isLoading ? (
        <p className="text-sm text-ink/60">Loading book details…</p>
      ) : null}
      {query.isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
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

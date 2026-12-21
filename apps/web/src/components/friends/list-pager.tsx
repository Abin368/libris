'use client';

import { useEffect } from 'react';

import { CompactButton } from '@/components/friends/compact-button';

/** Step back a page when the current one empties after a removal. */
export function useStepBackWhenEmpty(
  isEmptyPage: boolean,
  offset: number,
  pageSize: number,
  setOffset: (offset: number) => void,
): void {
  useEffect(() => {
    if (isEmptyPage && offset > 0) {
      setOffset(Math.max(0, offset - pageSize));
    }
  }, [isEmptyPage, offset, pageSize, setOffset]);
}

export function ListPager({
  offset,
  pageSize,
  total,
  onChange,
  disabled = false,
}: {
  offset: number;
  pageSize: number;
  total: number;
  onChange: (offset: number) => void;
  disabled?: boolean;
}) {
  if (total <= pageSize && offset === 0) {
    return null;
  }
  return (
    <div className="flex items-center justify-between gap-3 pt-2">
      <CompactButton
        disabled={disabled || offset === 0}
        onClick={() => onChange(Math.max(0, offset - pageSize))}
      >
        Previous
      </CompactButton>
      <p className="text-xs text-muted">
        {total === 0
          ? 'No results'
          : `${Math.min(offset + 1, total)}–${Math.min(offset + pageSize, total)} of ${total}`}
      </p>
      <CompactButton
        disabled={disabled || offset + pageSize >= total}
        onClick={() => onChange(offset + pageSize)}
      >
        Next
      </CompactButton>
    </div>
  );
}

export function ListState({
  loading,
  error,
  empty,
  loadingLabel,
  errorLabel,
  emptyLabel,
  onRetry,
}: {
  loading: boolean;
  error: boolean;
  empty: boolean;
  loadingLabel: string;
  errorLabel: string;
  emptyLabel: React.ReactNode;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <p className="py-3 text-sm text-muted" role="status" aria-live="polite">
        {loadingLabel}
      </p>
    );
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center gap-3 py-3 text-sm" role="alert">
        <span className="text-red-300">{errorLabel}</span>
        <CompactButton onClick={onRetry}>Retry</CompactButton>
      </div>
    );
  }
  if (empty) {
    return <p className="py-3 text-sm text-muted">{emptyLabel}</p>;
  }
  return null;
}

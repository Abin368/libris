'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';

import { api, ApiError } from '@/lib/api-client';
import {
  COVER_ISSUE_TYPE_LABELS,
  COVER_ISSUE_TYPES,
  type CoverIssueType,
} from '@/lib/cover-reports';

interface ReportCoverIssueDialogProps {
  open: boolean;
  onClose: () => void;
  bookTitle: string;
  catalogBookId?: string;
  providerVolumeId?: string;
}

export function ReportCoverIssueDialog({
  open,
  onClose,
  bookTitle,
  catalogBookId,
  providerVolumeId,
}: ReportCoverIssueDialogProps) {
  const queryClient = useQueryClient();
  const [issueType, setIssueType] = useState<CoverIssueType>('MISSING');
  const [description, setDescription] = useState('');
  const [suggestedImageUrl, setSuggestedImageUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    setIssueType('MISSING');
    setDescription('');
    setSuggestedImageUrl('');
    setError(null);
    setSuccess(null);
  }, [open]);

  const mutation = useMutation({
    mutationFn: () =>
      api.createCoverIssueReport({
        bookId: catalogBookId,
        providerVolumeId: catalogBookId ? undefined : providerVolumeId,
        issueType,
        description: description.trim() || undefined,
        suggestedImageUrl: suggestedImageUrl.trim() || undefined,
      }),
    onSuccess: async () => {
      setSuccess('Thanks — your cover report was submitted.');
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['cover-reports'] });
    },
    onError: (err: unknown) => {
      setSuccess(null);
      if (err instanceof ApiError) {
        setError(err.message);
        return;
      }
      setError('Could not submit the cover report.');
    },
  });

  if (!open) {
    return null;
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    if (!catalogBookId && !providerVolumeId) {
      setError('This book cannot be reported yet.');
      return;
    }
    mutation.mutate();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-cover-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-border bg-surface p-5 shadow-glow-sm sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="report-cover-title"
              className="font-display text-2xl text-ink"
            >
              Report cover issue
            </h2>
            <p className="mt-1 text-sm text-secondary line-clamp-2">
              {bookTitle}
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost px-3 py-1.5 text-sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">Issue type</span>
            <select
              className="input-field"
              value={issueType}
              onChange={(event) =>
                setIssueType(event.target.value as CoverIssueType)
              }
              required
            >
              {COVER_ISSUE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {COVER_ISSUE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">
              Description (optional)
            </span>
            <textarea
              className="input-field min-h-24 resize-y"
              value={description}
              maxLength={2000}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What looks wrong with this cover?"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-medium text-ink">
              Suggested image URL (optional)
            </span>
            <input
              className="input-field"
              type="url"
              value={suggestedImageUrl}
              maxLength={2048}
              onChange={(event) => setSuggestedImageUrl(event.target.value)}
              placeholder="https://…"
            />
            <span className="block text-xs text-muted">
              Must be an http(s) image URL. This never changes the shared catalog
              cover by itself.
            </span>
          </label>

          {error ? <p className="state-panel-error">{error}</p> : null}
          {success ? (
            <p className="rounded-xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-ink">
              {success}
            </p>
          ) : null}

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={mutation.isPending || Boolean(success)}
            >
              {mutation.isPending ? 'Submitting…' : 'Submit report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

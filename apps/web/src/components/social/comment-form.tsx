'use client';

import { useId, useState, type FormEvent } from 'react';

import { CompactButton, InlineMessage } from '@/components/friends/compact-button';
import { COMMENT_MAX_LENGTH } from '@/lib/social';

type CommentFormProps = {
  label: string;
  submitLabel: string;
  initialValue?: string;
  pending: boolean;
  error: string | null;
  autoFocus?: boolean;
  onSubmit: (body: string) => Promise<unknown>;
  onCancel?: () => void;
};

export function CommentForm({
  label,
  submitLabel,
  initialValue = '',
  pending,
  error,
  autoFocus = false,
  onSubmit,
  onCancel,
}: CommentFormProps) {
  const fieldId = useId();
  const [value, setValue] = useState(initialValue);
  const trimmed = value.trim();
  const unchanged = trimmed === initialValue.trim();
  const canSubmit =
    trimmed.length > 0 && trimmed.length <= COMMENT_MAX_LENGTH && !unchanged;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || pending) {
      return;
    }
    try {
      await onSubmit(trimmed);
      setValue('');
    } catch {
      // The caller surfaces the error message; keep the draft for retry.
    }
  }

  return (
    <form className="space-y-2" onSubmit={(event) => void handleSubmit(event)}>
      <label htmlFor={fieldId} className="sr-only">
        {label}
      </label>
      <textarea
        id={fieldId}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={COMMENT_MAX_LENGTH}
        rows={2}
        disabled={pending}
        autoFocus={autoFocus}
        placeholder={label}
        className="input-field min-h-[3.5rem] resize-y text-sm leading-relaxed"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-muted">
          {trimmed.length}/{COMMENT_MAX_LENGTH}
        </span>
        <div className="flex gap-2">
          {onCancel ? (
            <CompactButton onClick={onCancel} disabled={pending}>
              Cancel
            </CompactButton>
          ) : null}
          <CompactButton
            type="submit"
            variant="primary"
            disabled={!canSubmit || pending}
          >
            {pending ? 'Saving…' : submitLabel}
          </CompactButton>
        </div>
      </div>
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    </form>
  );
}

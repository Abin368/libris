'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { CompactButton } from '@/components/friends/compact-button';

type CopyState = 'idle' | 'copied' | 'failed';

export function LibrisIdCopy({ librisId }: { librisId: string }) {
  const [state, setState] = useState<CopyState>('idle');

  useEffect(() => {
    if (state === 'idle') {
      return;
    }
    const timer = window.setTimeout(() => setState('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(librisId);
      setState('copied');
    } catch {
      setState('failed');
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="text-sm text-secondary">
        Libris ID{' '}
        <span className="font-mono text-base text-ink">{librisId}</span>
      </p>
      <CompactButton
        onClick={() => void copy()}
        aria-label={`Copy Libris ID ${librisId}`}
      >
        {state === 'copied' ? (
          <Check className="h-4 w-4 text-accent" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {state === 'copied' ? 'Copied' : 'Copy'}
      </CompactButton>
      <span role="status" aria-live="polite" className="text-xs text-secondary">
        {state === 'copied' ? 'Libris ID copied to clipboard.' : null}
        {state === 'failed'
          ? 'Could not copy. Select the ID and copy it manually.'
          : null}
      </span>
    </div>
  );
}

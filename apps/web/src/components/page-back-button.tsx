'use client';

import { useRouter } from 'next/navigation';

interface PageBackButtonProps {
  /** Used when there is no useful browser history to go back to. */
  fallbackHref?: string;
  label?: string;
  className?: string;
}

/**
 * Top-of-page back control. Prefers browser history; falls back to a safe href.
 */
export function PageBackButton({
  fallbackHref = '/',
  label = 'Go back',
  className = '',
}: PageBackButtonProps) {
  const router = useRouter();

  function handleClick() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
      return;
    }
    router.push(fallbackHref);
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label={label}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-ink transition hover:border-accent hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  );
}

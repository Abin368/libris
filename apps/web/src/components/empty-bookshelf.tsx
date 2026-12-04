import Link from 'next/link';

export type EmptyBookshelfVariant =
  | 'library'
  | 'currently-reading'
  | 'want-to-read'
  | 'read';

interface EmptyBookshelfProps {
  variant?: EmptyBookshelfVariant;
  /** When false, omit the large illustration (per-category empties). */
  showIllustration?: boolean;
  className?: string;
}

const COPY: Record<
  EmptyBookshelfVariant,
  { title: string; body: string; cta: string }
> = {
  library: {
    title: 'Your bookshelf is waiting for its first story.',
    body: 'Discover titles and save them to start building your personal shelf.',
    cta: 'Discover books',
  },
  'currently-reading': {
    title: 'Nothing on your nightstand yet.',
    body: 'Move a saved book here when you start reading it.',
    cta: 'Discover books',
  },
  'want-to-read': {
    title: 'Your wish list is empty.',
    body: 'Save titles from discovery to read later.',
    cta: 'Discover books',
  },
  read: {
    title: 'No finished books yet.',
    body: 'Mark a title as read when you complete it.',
    cta: 'Discover books',
  },
};

/**
 * Empty-state presentation for My Library — CSS bookshelf illustration
 * for the overall empty library; compact copy for individual categories.
 */
export function EmptyBookshelf({
  variant = 'library',
  showIllustration = variant === 'library',
  className = '',
}: EmptyBookshelfProps) {
  const copy = COPY[variant];

  return (
    <div
      className={`empty-bookshelf ${showIllustration ? 'empty-bookshelf--featured' : 'empty-bookshelf--compact'} ${className}`.trim()}
      role="status"
    >
      {showIllustration ? (
        <div className="empty-bookshelf__art" aria-hidden="true">
          <div className="empty-bookshelf__shelf empty-bookshelf__shelf--back" />
          <div className="empty-bookshelf__shelf empty-bookshelf__shelf--mid">
            <span className="empty-bookshelf__book empty-bookshelf__book--a" />
            <span className="empty-bookshelf__book empty-bookshelf__book--b" />
            <span className="empty-bookshelf__book empty-bookshelf__book--c" />
            <span className="empty-bookshelf__gap" />
            <span className="empty-bookshelf__book empty-bookshelf__book--d" />
          </div>
          <div className="empty-bookshelf__shelf empty-bookshelf__shelf--front">
            <span className="empty-bookshelf__book empty-bookshelf__book--e" />
            <span className="empty-bookshelf__gap empty-bookshelf__gap--wide" />
            <span className="empty-bookshelf__book empty-bookshelf__book--f" />
            <span className="empty-bookshelf__book empty-bookshelf__book--g" />
          </div>
          <div className="empty-bookshelf__plank" />
          <div className="empty-bookshelf__glow" />
        </div>
      ) : null}

      <div className="empty-bookshelf__copy">
        <p className="empty-bookshelf__title font-display">{copy.title}</p>
        <p className="empty-bookshelf__body">{copy.body}</p>
        <Link href="/" className="btn-primary mt-4 inline-flex">
          {copy.cta}
        </Link>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';

export const BOOK_PAGE_LOADER_MESSAGES = [
  'Turning to your next chapter...',
  'Finding your next read...',
  'Opening your bookshelf...',
  'Gathering your recommendations...',
] as const;

export type BookPageLoaderMessage =
  (typeof BOOK_PAGE_LOADER_MESSAGES)[number] | string;

interface BookPageLoaderProps {
  /** Contextual status copy shown under the illustration. */
  message?: BookPageLoaderMessage;
  /** Visual size: full for route/bootstrap, compact for section loading. */
  size?: 'full' | 'compact';
  className?: string;
}

/**
 * Premium cinematic closed-to-open book loader for meaningful route/section waits.
 * Animation is CSS-only; starts paused (`data-animating="false"`) on both SSR
 * and the first client paint, then enables after mount / viewport visibility.
 * `prefers-reduced-motion` forces a static illuminated open-book state via CSS.
 */
export function BookPageLoader({
  message = 'Turning to your next chapter...',
  size = 'full',
  className = '',
}: BookPageLoaderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Always start false so server HTML and the hydration pass emit the same attribute.
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    const node = rootRef.current;
    setAnimating(true);

    if (!node || typeof IntersectionObserver === 'undefined') {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setAnimating(entry?.isIntersecting ?? true);
      },
      { threshold: 0.15 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const sizeClass =
    size === 'compact' ? 'book-page-loader--compact' : 'book-page-loader--full';

  return (
    <div
      ref={rootRef}
      className={`book-page-loader ${sizeClass} ${className}`.trim()}
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-animating={animating ? 'true' : 'false'}
    >
      <div className="book-page-loader__stage" aria-hidden="true">
        <div className="book-page-loader__atmosphere" />
        <div className="book-page-loader__glow" />
        <span className="book-page-loader__particle book-page-loader__particle--1" />
        <span className="book-page-loader__particle book-page-loader__particle--2" />
        <span className="book-page-loader__particle book-page-loader__particle--3" />
        <span className="book-page-loader__particle book-page-loader__particle--4" />
        <span className="book-page-loader__particle book-page-loader__particle--5" />
        <div className="book-page-loader__scene">
          <div className="book-page-loader__book">
            <div className="book-page-loader__cover book-page-loader__cover--back">
              <span className="book-page-loader__foil" />
            </div>
            <div className="book-page-loader__page book-page-loader__page--left" />
            <div className="book-page-loader__page book-page-loader__page--stack-c" />
            <div className="book-page-loader__page book-page-loader__page--stack-b" />
            <div className="book-page-loader__page book-page-loader__page--stack-a" />
            <div className="book-page-loader__page book-page-loader__page--turn book-page-loader__page--turn-c" />
            <div className="book-page-loader__page book-page-loader__page--turn book-page-loader__page--turn-b" />
            <div className="book-page-loader__page book-page-loader__page--turn book-page-loader__page--turn-a" />
            <div className="book-page-loader__light" />
            <div className="book-page-loader__cover book-page-loader__cover--front">
              <span className="book-page-loader__crest" />
              <span className="book-page-loader__title-rule" />
            </div>
            <div className="book-page-loader__spine" />
          </div>
        </div>
      </div>
      <p className="book-page-loader__message">{message}</p>
    </div>
  );
}

'use client';

import { useEffect, useState } from 'react';

const SCROLL_THRESHOLD_PX = 400;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Fixed circular back-to-top control. Mount once per view — do not nest
 * multiple instances on the same page tree.
 */
export function BackToTop() {
  const [visible, setVisible] = useState(false);
  const [suppressed, setSuppressed] = useState(false);

  useEffect(() => {
    function updateVisibility() {
      setVisible(window.scrollY > SCROLL_THRESHOLD_PX);
    }

    updateVisibility();
    window.addEventListener('scroll', updateVisibility, { passive: true });
    return () => window.removeEventListener('scroll', updateVisibility);
  }, []);

  useEffect(() => {
    function syncOverlayState() {
      const dialogOpen = Boolean(
        document.querySelector('[role="dialog"][aria-modal="true"]'),
      );
      // Hide while a dropdown menu is open so the FAB cannot cover menu items.
      const menuOpen = Boolean(document.querySelector('[role="menu"]'));
      setSuppressed(dialogOpen || menuOpen);
    }

    syncOverlayState();
    const observer = new MutationObserver(syncOverlayState);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['role', 'aria-modal', 'aria-expanded', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  function scrollToTop() {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  if (!visible || suppressed) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Back to top"
      className="back-to-top-button fixed z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent text-canvas shadow-glow-sm transition hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-6 w-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.25"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 19V5" />
        <path d="M5 12l7-7 7 7" />
      </svg>
    </button>
  );
}

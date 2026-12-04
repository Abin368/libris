'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { BookCover } from '@/components/book-cover';
import { LANDING_BOOK_COVERS } from '@/lib/landing-books';

const FEATURES = [
  {
    title: 'Discover books',
    description:
      'Browse curated shelves and search Google Books for titles that match your taste.',
  },
  {
    title: 'Build your library',
    description:
      'Save books into a personal collection you can return to whenever you like.',
  },
  {
    title: 'Track your reading',
    description:
      'Mark progress as you go and keep your reading journey organised in one place.',
  },
  {
    title: 'Rate and review',
    description:
      'Share honest ratings and reviews so other readers can decide what to open next.',
  },
  {
    title: 'Connect with readers',
    description:
      'Follow fellow readers, catch their activity, and stay close to a lively reading community.',
  },
  {
    title: 'Personal recommendations',
    description:
      'Get suggestions shaped by your interests, ratings and the books you already love.',
  },
] as const;

export function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <div className="relative overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-canvas"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-20 border-b border-border/70 bg-canvas/85 backdrop-blur-md supports-[backdrop-filter]:bg-canvas/70">
        <div
          className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4 lg:px-8"
          style={{
            paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
            paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))',
          }}
        >
          <Link
            href="/"
            className="font-display text-[1.75rem] leading-none tracking-tight text-ink sm:text-4xl"
          >
            Libris
          </Link>

          <nav
            className="hidden items-center gap-6 md:flex"
            aria-label="Primary"
          >
            <a href="#discover" className="nav-link">
              Discover
            </a>
            <a href="#about" className="nav-link">
              About
            </a>
            <Link href="/login" className="nav-link">
              Log in
            </Link>
            <Link href="/register" className="btn-primary px-4 py-2 text-base">
              Sign up
            </Link>
          </nav>

          <button
            type="button"
            className="btn-ghost md:hidden"
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? 'Close' : 'Menu'}
          </button>
        </div>

        {menuOpen ? (
          <nav
            id="mobile-nav"
            className="border-t border-border px-4 py-4 md:hidden"
            aria-label="Mobile"
            style={{
              paddingLeft: 'max(1rem, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(1rem, env(safe-area-inset-right, 0px))',
            }}
          >
            <div className="mx-auto flex max-w-6xl flex-col gap-2">
              <a
                href="#discover"
                className="nav-mobile-link"
                onClick={() => setMenuOpen(false)}
              >
                Discover
              </a>
              <a
                href="#about"
                className="nav-mobile-link"
                onClick={() => setMenuOpen(false)}
              >
                About
              </a>
              <Link
                href="/login"
                className="nav-mobile-link"
                onClick={() => setMenuOpen(false)}
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="btn-primary mt-1 w-full"
                onClick={() => setMenuOpen(false)}
              >
                Sign up
              </Link>
            </div>
          </nav>
        ) : null}
      </header>

      <main id="main-content">
        <section className="relative mx-auto grid w-full max-w-6xl gap-10 px-4 pb-14 pt-10 sm:gap-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-10 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="relative z-10 mx-auto w-full max-w-2xl text-center lg:mx-0 lg:text-left">
            <p className="font-display text-5xl tracking-tight text-accent sm:text-6xl lg:text-7xl">
              Libris
            </p>
            <h1 className="mt-4 font-display text-[1.85rem] leading-tight text-ink sm:mt-5 sm:text-4xl lg:text-5xl">
              Every book has a place in your story.
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-base text-secondary sm:mt-6 sm:text-xl lg:mx-0">
              Discover your next favourite book, build your personal library,
              track your reading journey and connect with fellow readers.
            </p>
            <div className="mt-8 flex w-full flex-col gap-3 sm:mt-9 sm:flex-row sm:flex-wrap sm:justify-center lg:justify-start">
              <Link
                href="/register"
                className="btn-primary w-full shadow-glow-sm sm:w-auto"
              >
                Start exploring
              </Link>
              <Link href="/login" className="btn-secondary w-full sm:w-auto">
                Sign in
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[22rem] sm:max-w-md lg:max-w-none">
            <div className="pointer-events-none absolute -inset-6 rounded-full bg-accent/15 blur-3xl sm:-inset-8" />
            <div className="relative space-y-2.5 sm:space-y-4">
              <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
                {LANDING_BOOK_COVERS.slice(0, 3).map((book, index) => (
                  <div
                    key={book.id}
                    className={`relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border ${
                      index === 1
                        ? 'translate-y-3 sm:translate-y-6'
                        : index === 2
                          ? 'translate-y-1.5 sm:translate-y-3'
                          : ''
                    } motion-safe:transition-transform motion-safe:duration-500`}
                  >
                    <BookCover
                      title={book.title}
                      authors={[book.author]}
                      coverImageUrl={book.coverImageUrl}
                      sizes="(max-width: 640px) 28vw, (max-width: 1024px) 30vw, 140px"
                      priority
                      sharpenGoogleCover={false}
                    />
                  </div>
                ))}
              </div>
              <div className="mx-auto grid max-w-[72%] grid-cols-2 gap-2.5 sm:max-w-[70%] sm:gap-4">
                {LANDING_BOOK_COVERS.slice(3).map((book, index) => (
                  <div
                    key={book.id}
                    className={`relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border ${
                      index === 0
                        ? 'translate-y-1.5 sm:translate-y-3'
                        : 'translate-y-3 sm:translate-y-6'
                    } motion-safe:transition-transform motion-safe:duration-500`}
                  >
                    <BookCover
                      title={book.title}
                      authors={[book.author]}
                      coverImageUrl={book.coverImageUrl}
                      sizes="(max-width: 640px) 28vw, (max-width: 1024px) 30vw, 140px"
                      sharpenGoogleCover={false}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section
          id="discover"
          className="border-y border-border/80 bg-surface/40 py-12 sm:py-20"
        >
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl text-ink sm:text-4xl">
                A shelf worth lingering over
              </h2>
              <p className="mt-3 text-base text-secondary sm:text-lg">
                Contemporary favourites and enduring adventures — five titles
                worth lingering over before you build your own shelf.
              </p>
            </div>

            <ul className="-mx-4 mt-8 flex gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] sm:mx-0 sm:mt-10 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible sm:px-0 md:grid-cols-5">
              {LANDING_BOOK_COVERS.map((book) => (
                <li key={book.id} className="w-[7.25rem] shrink-0 sm:w-auto">
                  <figure className="space-y-2.5 sm:space-y-3">
                    <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border">
                      <BookCover
                        title={book.title}
                        authors={[book.author]}
                        coverImageUrl={book.coverImageUrl}
                        sizes="(max-width: 640px) 116px, 160px"
                        sharpenGoogleCover={false}
                      />
                    </div>
                    <figcaption>
                      <p className="line-clamp-2 text-sm font-medium leading-snug text-ink sm:text-base">
                        {book.title}
                      </p>
                      <p className="mt-1 line-clamp-1 text-xs text-muted sm:text-sm">
                        {book.author}
                      </p>
                    </figcaption>
                  </figure>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id="about"
          className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl text-ink sm:text-4xl">
              Built for how you actually read
            </h2>
            <p className="mt-3 text-base text-secondary sm:text-lg">
              Libris brings discovery, your library, progress tracking and
              community into one calm reading home.
            </p>
          </div>

          <div className="mt-10 grid gap-8 sm:mt-12 sm:grid-cols-2 lg:grid-cols-3 lg:gap-10">
            {FEATURES.map((feature, index) => (
              <article key={feature.title} className="space-y-2.5 sm:space-y-3">
                <p className="font-display text-2xl text-accent">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <h3 className="text-lg font-semibold text-ink sm:text-xl">
                  {feature.title}
                </h3>
                <p className="text-base leading-relaxed text-secondary">
                  {feature.description}
                </p>
              </article>
            ))}
          </div>
        </section>

        <section className="border-t border-border/80 bg-surface/50">
          <div className="mx-auto flex w-full max-w-6xl flex-col items-stretch gap-6 px-4 py-12 sm:items-start sm:px-6 sm:py-20 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl text-ink sm:text-4xl">
                Begin your Libris shelf today
              </h2>
              <p className="mt-3 text-base text-secondary sm:text-lg">
                Create a free account and start discovering books that belong
                in your story.
              </p>
            </div>
            <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap">
              <Link
                href="/register"
                className="btn-primary w-full shadow-glow-sm sm:w-auto"
              >
                Get started
              </Link>
              <Link href="/login" className="btn-secondary w-full sm:w-auto">
                I already have an account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer
        className="border-t border-border bg-canvas"
        style={{
          paddingBottom: 'max(0px, env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <p className="font-display text-2xl text-ink">Libris</p>
            <p className="mt-1 text-base text-muted">
              Discover. Collect. Keep reading.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-5 gap-y-3" aria-label="Footer">
            <a href="#discover" className="nav-link">
              Discover
            </a>
            <a href="#about" className="nav-link">
              About
            </a>
            <Link href="/login" className="nav-link">
              Log in
            </Link>
            <Link
              href="/register"
              className="nav-link text-accent hover:text-accent-hover"
            >
              Sign up
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useState } from 'react';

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

  return (
    <div className="relative overflow-x-hidden">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-4 focus:py-2 focus:text-canvas"
      >
        Skip to content
      </a>

      <header className="relative z-20 border-b border-border/70 bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="font-display text-3xl tracking-tight text-ink sm:text-4xl"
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
          >
            <div className="mx-auto flex max-w-6xl flex-col gap-3">
              <a
                href="#discover"
                className="nav-link py-1"
                onClick={() => setMenuOpen(false)}
              >
                Discover
              </a>
              <a
                href="#about"
                className="nav-link py-1"
                onClick={() => setMenuOpen(false)}
              >
                About
              </a>
              <Link
                href="/login"
                className="nav-link py-1"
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
        <section className="relative mx-auto grid w-full max-w-6xl gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:items-center lg:gap-10 lg:px-8 lg:pb-24 lg:pt-20">
          <div className="relative z-10 max-w-2xl">
            <p className="font-display text-5xl tracking-tight text-accent sm:text-6xl lg:text-7xl">
              Libris
            </p>
            <h1 className="mt-5 font-display text-3xl text-ink sm:text-4xl lg:text-5xl">
              Every book has a place in your story.
            </h1>
            <p className="mt-6 max-w-xl text-lg text-secondary sm:text-xl">
              Discover your next favourite book, build your personal library,
              track your reading journey and connect with fellow readers.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Link href="/register" className="btn-primary shadow-glow-sm">
                Start exploring
              </Link>
              <Link href="/login" className="btn-secondary">
                Sign in
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-md lg:max-w-none">
            <div className="pointer-events-none absolute -inset-8 rounded-full bg-accent/15 blur-3xl" />
            <div className="relative space-y-3 sm:space-y-4">
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {LANDING_BOOK_COVERS.slice(0, 3).map((book, index) => (
                  <div
                    key={book.id}
                    className={`relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border ${
                      index === 1
                        ? 'translate-y-4 sm:translate-y-6'
                        : index === 2
                          ? 'translate-y-2 sm:translate-y-3'
                          : ''
                    } motion-safe:transition-transform motion-safe:duration-500`}
                  >
                    <BookCover
                      title={book.title}
                      authors={[book.author]}
                      coverImageUrl={book.coverImageUrl}
                      sizes="(max-width: 1024px) 30vw, 140px"
                      priority
                      sharpenGoogleCover={false}
                    />
                  </div>
                ))}
              </div>
              <div className="mx-auto grid max-w-[70%] grid-cols-2 gap-3 sm:gap-4">
                {LANDING_BOOK_COVERS.slice(3).map((book, index) => (
                  <div
                    key={book.id}
                    className={`relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border ${
                      index === 0
                        ? 'translate-y-2 sm:translate-y-3'
                        : 'translate-y-4 sm:translate-y-6'
                    } motion-safe:transition-transform motion-safe:duration-500`}
                  >
                    <BookCover
                      title={book.title}
                      authors={[book.author]}
                      coverImageUrl={book.coverImageUrl}
                      sizes="(max-width: 1024px) 30vw, 140px"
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
          className="border-y border-border/80 bg-surface/40 py-16 sm:py-20"
        >
          <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <h2 className="font-display text-3xl text-ink sm:text-4xl">
                A shelf worth lingering over
              </h2>
              <p className="mt-3 text-lg text-secondary">
                Contemporary favourites and enduring adventures — five titles
                worth lingering over before you build your own shelf.
              </p>
            </div>

            <ul className="mt-10 flex gap-4 overflow-x-auto pb-2 sm:grid sm:grid-cols-3 sm:gap-5 sm:overflow-visible md:grid-cols-5">
              {LANDING_BOOK_COVERS.map((book) => (
                <li
                  key={book.id}
                  className="w-28 shrink-0 sm:w-auto"
                >
                  <figure className="space-y-3">
                    <div className="relative aspect-[2/3] overflow-hidden rounded-md bg-elevated shadow-glow-sm ring-1 ring-border">
                      <BookCover
                        title={book.title}
                        authors={[book.author]}
                        coverImageUrl={book.coverImageUrl}
                        sizes="112px"
                        sharpenGoogleCover={false}
                      />
                    </div>
                    <figcaption>
                      <p className="line-clamp-2 text-base font-medium leading-snug text-ink">
                        {book.title}
                      </p>
                      <p className="mt-1 line-clamp-1 text-sm text-muted">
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
          className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8"
        >
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl text-ink sm:text-4xl">
              Built for how you actually read
            </h2>
            <p className="mt-3 text-lg text-secondary">
              Libris brings discovery, your library, progress tracking and
              community into one calm reading home.
            </p>
          </div>

          <div className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3 lg:gap-10">
            {FEATURES.map((feature, index) => (
              <article key={feature.title} className="space-y-3">
                <p className="font-display text-2xl text-accent">
                  {String(index + 1).padStart(2, '0')}
                </p>
                <h3 className="text-xl font-semibold text-ink">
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
          <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 sm:py-20 lg:flex-row lg:items-center lg:justify-between lg:px-8">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl text-ink sm:text-4xl">
                Begin your Libris shelf today
              </h2>
              <p className="mt-3 text-lg text-secondary">
                Create a free account and start discovering books that belong
                in your story.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/register" className="btn-primary shadow-glow-sm">
                Get started
              </Link>
              <Link href="/login" className="btn-secondary">
                I already have an account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-canvas">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div>
            <p className="font-display text-2xl text-ink">Libris</p>
            <p className="mt-1 text-base text-muted">
              Discover. Collect. Keep reading.
            </p>
          </div>
          <nav className="flex flex-wrap gap-5" aria-label="Footer">
            <a href="#discover" className="nav-link">
              Discover
            </a>
            <a href="#about" className="nav-link">
              About
            </a>
            <Link href="/login" className="nav-link">
              Log in
            </Link>
            <Link href="/register" className="nav-link text-accent hover:text-accent-hover">
              Sign up
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

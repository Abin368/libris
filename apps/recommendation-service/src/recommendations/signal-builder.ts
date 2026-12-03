import { categoryOverlapsGenres, normalizeGenreIds } from '../engine/genres.js';
import type { LibraryBookMeta, UserRating, UserSignals } from '../engine/types.js';
import type { StoredBookDetails } from '../book-catalog/book-catalog.client.js';
import type { LibraryEntrySummary } from '../reading-service/reading-service.client.js';

function titleAuthorKey(title: string, authors: readonly string[]): string {
  const a = authors.map((x) => x.trim().toLowerCase()).sort().join('|');
  return `${title.trim().toLowerCase()}::${a}`;
}

function majorityLanguage(books: readonly StoredBookDetails[]): string | null {
  const counts = new Map<string, number>();
  for (const book of books) {
    if (!book.language) {
      continue;
    }
    const key = book.language.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [lang, count] of counts) {
    if (count > bestCount) {
      best = lang;
      bestCount = count;
    }
  }
  return best;
}

export function buildUserSignals(params: {
  preferredGenres: readonly string[];
  libraryEntries: readonly LibraryEntrySummary[];
  storedByBookId: Map<string, StoredBookDetails | null>;
  ratings: readonly UserRating[];
}): UserSignals {
  const libraryBookIds = new Set<string>();
  const libraryVolumeIds = new Set<string>();
  const libraryTitleAuthorKeys = new Set<string>();

  const readingListMeta: LibraryBookMeta[] = [];
  const completedMeta: LibraryBookMeta[] = [];
  const allStored: StoredBookDetails[] = [];

  for (const entry of params.libraryEntries) {
    libraryBookIds.add(entry.bookId);
    const stored = params.storedByBookId.get(entry.bookId);
    if (!stored) {
      continue;
    }
    allStored.push(stored);
    libraryVolumeIds.add(stored.providerVolumeId);
    libraryTitleAuthorKeys.add(
      titleAuthorKey(stored.title, stored.authors),
    );

    const meta: LibraryBookMeta = {
      bookId: stored.id,
      providerVolumeId: stored.providerVolumeId,
      title: stored.title,
      authors: stored.authors,
      categories: stored.categories,
      language: stored.language,
      status: entry.status,
    };

    if (entry.status === 'READ') {
      completedMeta.push(meta);
    }
    if (
      entry.status === 'WANT_TO_READ' ||
      entry.status === 'CURRENTLY_READING'
    ) {
      readingListMeta.push(meta);
    }
  }

  const highRatedBookIds = new Set(
    params.ratings.filter((r) => r.rating >= 4).map((r) => r.bookId),
  );
  const lowRatedBookIds = new Set(
    params.ratings.filter((r) => r.rating <= 2).map((r) => r.bookId),
  );

  const affinityGenreSet = new Set<string>();
  const positiveAuthors = new Set<string>();
  const highRatedCategories = new Set<string>();
  const lowRatedCategories = new Set<string>();

  for (const stored of allStored) {
    const ratedHigh = highRatedBookIds.has(stored.id);
    const completed = completedMeta.some((m) => m.bookId === stored.id);
    const active = readingListMeta.some((m) => m.bookId === stored.id);

    if (ratedHigh || completed) {
      for (const category of stored.categories) {
        affinityGenreSet.add(category);
      }
    }

    if (ratedHigh || completed || active) {
      for (const author of stored.authors) {
        positiveAuthors.add(author);
      }
    }

    if (highRatedBookIds.has(stored.id)) {
      for (const category of stored.categories) {
        highRatedCategories.add(category);
      }
    }
    if (lowRatedBookIds.has(stored.id)) {
      for (const category of stored.categories) {
        lowRatedCategories.add(category);
      }
    }
  }

  const preferred = normalizeGenreIds(params.preferredGenres);
  const affinityFromPrefs = preferred.filter((g) =>
    allStored.some((b) => categoryOverlapsGenres(b.categories, [g])),
  );

  return {
    preferredGenres: preferred,
    affinityGenres: [
      ...new Set([
        ...affinityFromPrefs,
        ...[...affinityGenreSet].map((c) => c.toLowerCase()),
      ]),
    ],
    positiveAuthors: [...positiveAuthors],
    majorityLanguage: majorityLanguage(allStored),
    highRatedCategories: [...highRatedCategories],
    lowRatedCategories: [...lowRatedCategories],
    readingListMeta,
    completedMeta,
    libraryBookIds,
    libraryVolumeIds,
    libraryTitleAuthorKeys,
  };
}
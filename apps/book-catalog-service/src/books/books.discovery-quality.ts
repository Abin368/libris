/** Enough provider results to filter/rank a strong shelf of 8. */
export const DISCOVERY_QUALITY_FETCH_LIMIT = 40;

export type BookLike = {
  providerVolumeId: string;
  title: string;
  authors: string[];
  coverImageUrl: string | null;
  publishedDate: string | null;
  isbn10: string | null;
  isbn13: string | null;
  averageRating?: number | null;
  ratingsCount?: number | null;
};

/**
 * Prefer books that can render a useful card: non-empty title, at least one
 * author, and a cover URL. Incomplete provider rows are skipped rather than
 * shown as empty placeholders.
 */
export function isDisplayableBook(book: BookLike): boolean {
  return hasTitleAndAuthor(book) && hasCover(book);
}

/** Title + author are the minimum for a usable catalog card. */
export function hasTitleAndAuthor(book: BookLike): boolean {
  return (
    book.title.trim().length > 0 &&
    book.authors.some((author) => author.trim().length > 0)
  );
}

export function hasCover(book: BookLike): boolean {
  return (
    typeof book.coverImageUrl === 'string' &&
    book.coverImageUrl.trim().length > 0
  );
}

function isbnKey(isbn: string | null | undefined): string | null {
  if (typeof isbn !== 'string') {
    return null;
  }
  const normalized = isbn.replace(/[\s-]/g, '').toLowerCase();
  return normalized.length > 0 ? normalized : null;
}

/**
 * Stable identity keys for cross-page / cross-shelf dedupe. Prefer provider
 * volume id, then ISBN-13, then ISBN-10.
 */
export function bookIdentityKeys(book: BookLike): string[] {
  const keys = [`vol:${book.providerVolumeId}`];
  const isbn13 = isbnKey(book.isbn13);
  if (isbn13) {
    keys.push(`isbn13:${isbn13}`);
  }
  const isbn10 = isbnKey(book.isbn10);
  if (isbn10) {
    keys.push(`isbn10:${isbn10}`);
  }
  return keys;
}

function titleAuthorKey(book: BookLike): string | null {
  const title = book.title.trim().toLowerCase();
  const author = book.authors
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .join('|');
  if (!title || !author) {
    return null;
  }
  return `ta:${title}::${author}`;
}

/**
 * Removes duplicates while preserving first-seen order.
 * Identity is provider volume / ISBN, plus a soft title+author key so Google
 * editions of the same catalogue work do not flood a shelf.
 */
export function dedupeBooks<T extends BookLike>(books: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const book of books) {
    const keys = bookIdentityKeys(book);
    const softKey = titleAuthorKey(book);
    if (softKey) {
      keys.push(softKey);
    }
    if (keys.some((key) => seen.has(key))) {
      continue;
    }
    for (const key of keys) {
      seen.add(key);
    }
    result.push(book);
  }
  return result;
}

/**
 * Parses Google `publishedDate` values (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`) into
 * a comparable timestamp. Returns null when the date is missing or unusable —
 * callers must not invent dates.
 */
export function parsePublishedDate(
  publishedDate: string | null | undefined,
): number | null {
  if (typeof publishedDate !== 'string') {
    return null;
  }
  const trimmed = publishedDate.trim();
  if (!trimmed) {
    return null;
  }

  const yearOnly = /^(\d{4})$/.exec(trimmed);
  if (yearOnly) {
    const year = Number(yearOnly[1]);
    if (year < 1000 || year > 2100) {
      return null;
    }
    return Date.UTC(year, 0, 1);
  }

  const yearMonth = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (yearMonth) {
    const year = Number(yearMonth[1]);
    const month = Number(yearMonth[2]);
    if (year < 1000 || year > 2100 || month < 1 || month > 12) {
      return null;
    }
    return Date.UTC(year, month - 1, 1);
  }

  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (full) {
    const year = Number(full[1]);
    const month = Number(full[2]);
    const day = Number(full[3]);
    if (
      year < 1000 ||
      year > 2100 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31
    ) {
      return null;
    }
    const ms = Date.UTC(year, month - 1, day);
    const probe = new Date(ms);
    if (
      probe.getUTCFullYear() !== year ||
      probe.getUTCMonth() !== month - 1 ||
      probe.getUTCDate() !== day
    ) {
      return null;
    }
    return ms;
  }

  return null;
}

/**
 * Deterministic popularity score from Google Books rating signals.
 * Google does not expose a global popularity ranking; this uses
 * `ratingsCount * averageRating` so well-reviewed, widely rated books rise.
 * Missing signals score as 0 (sorted last, still deterministic via id).
 */
export function popularityScore(book: BookLike): number {
  const rating =
    typeof book.averageRating === 'number' &&
    Number.isFinite(book.averageRating) &&
    book.averageRating > 0
      ? book.averageRating
      : 0;
  const count =
    typeof book.ratingsCount === 'number' &&
    Number.isFinite(book.ratingsCount) &&
    book.ratingsCount > 0
      ? Math.trunc(book.ratingsCount)
      : 0;
  return rating * count;
}

export function compareByPopularity(a: BookLike, b: BookLike): number {
  const scoreDiff = popularityScore(b) - popularityScore(a);
  if (scoreDiff !== 0) {
    return scoreDiff;
  }
  const countA =
    typeof a.ratingsCount === 'number' && Number.isFinite(a.ratingsCount)
      ? a.ratingsCount
      : 0;
  const countB =
    typeof b.ratingsCount === 'number' && Number.isFinite(b.ratingsCount)
      ? b.ratingsCount
      : 0;
  if (countB !== countA) {
    return countB - countA;
  }
  const ratingA =
    typeof a.averageRating === 'number' && Number.isFinite(a.averageRating)
      ? a.averageRating
      : 0;
  const ratingB =
    typeof b.averageRating === 'number' && Number.isFinite(b.averageRating)
      ? b.averageRating
      : 0;
  if (ratingB !== ratingA) {
    return ratingB - ratingA;
  }
  // Keep Google relevance order for equal (including missing) rating signals.
  return 0;
}

/**
 * Keeps Google's newest-first order for books with parseable dates, then
 * appends undated volumes (without claiming they are new releases).
 */
export function rankNewestBooks<T extends BookLike>(books: T[]): T[] {
  const dated: T[] = [];
  const undated: T[] = [];
  for (const book of books) {
    if (parsePublishedDate(book.publishedDate) === null) {
      undated.push(book);
    } else {
      dated.push(book);
    }
  }
  return [...dated, ...undated];
}

export function rankPopularBooks<T extends BookLike>(books: T[]): T[] {
  return [...books].sort(compareByPopularity);
}

/**
 * Filters to displayable books, dedupes, applies ranking, and truncates.
 *
 * For `newest`, Google often returns recent volumes without cover art. Prefer
 * covered books first; if that yields fewer than `limit`, fill with title+author
 * volumes rather than leaving the shelf empty. Never invent publication dates.
 */
export function selectDiscoveryBooks<T extends BookLike>(
  books: T[],
  options: {
    limit: number;
    ranking: 'provider' | 'newest' | 'popularity';
  },
): T[] {
  if (options.ranking === 'newest') {
    const unique = dedupeBooks(books.filter(hasTitleAndAuthor));
    const ranked = rankNewestBooks(unique);
    const withCover = ranked.filter(hasCover);
    if (withCover.length >= options.limit) {
      return withCover.slice(0, options.limit);
    }
    const seen = new Set(withCover.map((book) => book.providerVolumeId));
    const filled = [...withCover];
    for (const book of ranked) {
      if (filled.length >= options.limit) {
        break;
      }
      if (seen.has(book.providerVolumeId)) {
        continue;
      }
      seen.add(book.providerVolumeId);
      filled.push(book);
    }
    return filled;
  }

  const prepared = dedupeBooks(books.filter(isDisplayableBook));
  const ranked =
    options.ranking === 'popularity'
      ? rankPopularBooks(prepared)
      : prepared;
  return ranked.slice(0, options.limit);
}

/**
 * Removes books from later sections when they already appeared earlier
 * (Latest Releases → Popular Books → genre shelves).
 */
export function excludeBooksSeenEarlier<T extends BookLike>(
  books: T[],
  seen: Set<string>,
): T[] {
  const kept: T[] = [];
  for (const book of books) {
    const keys = bookIdentityKeys(book);
    if (keys.some((key) => seen.has(key))) {
      continue;
    }
    kept.push(book);
  }
  return kept;
}

export function rememberBooks(seen: Set<string>, books: BookLike[]): void {
  for (const book of books) {
    for (const key of bookIdentityKeys(book)) {
      seen.add(key);
    }
  }
}

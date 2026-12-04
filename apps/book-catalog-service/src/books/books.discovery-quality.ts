/** Enough provider results to filter/rank a strong shelf of 8. */
export const DISCOVERY_QUALITY_FETCH_LIMIT = 40;

/** Prefer Latest Releases published within this many years when possible. */
export const LATEST_RELEASES_PREFERRED_MAX_AGE_YEARS = 3;

/** Hard ceiling — older dated volumes are dropped from newest shelves first. */
export const LATEST_RELEASES_ABSOLUTE_MAX_AGE_YEARS = 7;

/**
 * Reader-facing genre tokens preferred for Latest Releases / newest shelves.
 * Matched against Google `categories` and free-text title/description lightly.
 */
export const READER_FACING_GENRE_HINTS = [
  'fiction',
  'fantasy',
  'romance',
  'mystery',
  'thriller',
  'science fiction',
  'sci-fi',
  'contemporary',
  'literary',
  'adventure',
  'horror',
  'young adult',
  'juvenile fiction',
] as const;

const CATALOGUE_OR_ACADEMIC_TITLE =
  /\b(proceedings|journal of|issn|dissertation|thesis|abstracts?|yearbook|bibliography|encyclopedia|encyclopaedia|handbook of|collected papers|conference|symposium|catalogue|catalog|index to|contemporary authors|granger'?s index|subject headings|report of activities|strategy guide|fantasy football|book [ivxlcdm]+ of|doctoral|ph\.?d)\b/i;

const CATALOGUE_OR_ACADEMIC_CATEGORY =
  /\b(study aids|education|computers|technology & engineering|medical|law|mathematics|science \/|juvenile nonfiction|reference|business & economics)\b/i;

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
  categories?: string[] | null;
  description?: string | null;
  publisher?: string | null;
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
 * Formats a reliable publishedDate for UI when useful (year or year-month).
 * Returns null when the provider date is missing/unusable — never invents dates.
 */
export function formatReliablePublishedDate(
  publishedDate: string | null | undefined,
): string | null {
  if (typeof publishedDate !== 'string') {
    return null;
  }
  const trimmed = publishedDate.trim();
  if (!trimmed || parsePublishedDate(trimmed) === null) {
    return null;
  }
  if (/^\d{4}$/.test(trimmed) || /^\d{4}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (full) {
    return `${full[1]}-${full[2]}`;
  }
  return null;
}

function categoriesText(book: BookLike): string {
  return (book.categories ?? []).join(' ').toLowerCase();
}

/**
 * Hard reject for catalogue / academic / non-reader records that commonly
 * dominate Google `orderBy=newest` for broad fiction queries.
 */
export function isCatalogueOrAcademicRecord(book: BookLike): boolean {
  const title = book.title.trim();
  if (CATALOGUE_OR_ACADEMIC_TITLE.test(title)) {
    return true;
  }
  const categories = categoriesText(book);
  if (categories && CATALOGUE_OR_ACADEMIC_CATEGORY.test(categories)) {
    // Allow when the same record also clearly marks fiction genres.
    if (!isReaderFacingBook(book)) {
      return true;
    }
  }
  const publisher = (book.publisher ?? '').toLowerCase();
  if (
    /\b(university press|academic press|springer|elsevier|ieee|wiley-blackwell)\b/.test(
      publisher,
    ) &&
    !isReaderFacingBook(book)
  ) {
    return true;
  }
  return false;
}

export function isReaderFacingBook(book: BookLike): boolean {
  const haystack = `${categoriesText(book)} ${book.title}`.toLowerCase();
  return READER_FACING_GENRE_HINTS.some((hint) => haystack.includes(hint));
}

export function isWithinAgeYears(
  publishedDate: string | null | undefined,
  maxAgeYears: number,
  nowMs = Date.now(),
): boolean {
  const publishedMs = parsePublishedDate(publishedDate);
  if (publishedMs === null) {
    return false;
  }
  const ageMs = nowMs - publishedMs;
  if (ageMs < 0) {
    // Future-dated provider rows still count as recent.
    return true;
  }
  return ageMs <= maxAgeYears * 365.25 * 24 * 60 * 60 * 1000;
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

function compareByPublishedDateDesc(a: BookLike, b: BookLike): number {
  const dateA = parsePublishedDate(a.publishedDate);
  const dateB = parsePublishedDate(b.publishedDate);
  if (dateA !== null && dateB !== null && dateA !== dateB) {
    return dateB - dateA;
  }
  if (dateA !== null && dateB === null) {
    return -1;
  }
  if (dateA === null && dateB !== null) {
    return 1;
  }
  return 0;
}

/**
 * Newest ranking: sort parseable dates descending, then append undated volumes
 * (without claiming they are new releases).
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
  dated.sort(compareByPublishedDateDesc);
  return [...dated, ...undated];
}

export function rankPopularBooks<T extends BookLike>(books: T[]): T[] {
  return [...books].sort(compareByPopularity);
}

/**
 * Stable 32-bit hash for deterministic shelf rotation.
 */
export function hashDiscoveryToken(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic window start into a ranked candidate pool.
 */
export function discoveryRotationOffset(
  poolSize: number,
  limit: number,
  sessionSeed: string | undefined,
  rotation: number | undefined,
  sectionId: string,
): number {
  if (poolSize <= limit) {
    return 0;
  }
  const seed = sessionSeed?.trim() || 'default';
  const turn = Number.isFinite(rotation) ? Math.max(0, Math.trunc(rotation!)) : 0;
  const token = `${seed}:${turn}:${sectionId}`;
  return hashDiscoveryToken(token) % (poolSize - limit + 1);
}

export function takeRotatedWindow<T>(
  items: T[],
  limit: number,
  offset: number,
): T[] {
  if (items.length <= limit) {
    return items.slice(0, limit);
  }
  const maxStart = items.length - limit;
  const start = ((offset % (maxStart + 1)) + (maxStart + 1)) % (maxStart + 1);
  return items.slice(start, start + limit);
}

/**
 * Builds a quality-ordered newest candidate list. Broadens carefully when the
 * preferred recent/reader-facing pool is too small — never invents dates and
 * never prefers catalogue/academic records when better options exist.
 */
export function prepareNewestCandidates<T extends BookLike>(
  books: T[],
  nowMs = Date.now(),
): T[] {
  const unique = dedupeBooks(
    books.filter(hasTitleAndAuthor).filter((book) => !isCatalogueOrAcademicRecord(book)),
  );

  const preferred = unique.filter(
    (book) =>
      hasCover(book) &&
      isReaderFacingBook(book) &&
      isWithinAgeYears(
        book.publishedDate,
        LATEST_RELEASES_PREFERRED_MAX_AGE_YEARS,
        nowMs,
      ),
  );
  if (preferred.length > 0) {
    return rankNewestBooks(preferred);
  }

  const recentCovered = unique.filter(
    (book) =>
      hasCover(book) &&
      isWithinAgeYears(
        book.publishedDate,
        LATEST_RELEASES_PREFERRED_MAX_AGE_YEARS,
        nowMs,
      ),
  );
  if (recentCovered.length > 0) {
    return rankNewestBooks(recentCovered);
  }

  const absoluteRecent = unique.filter(
    (book) =>
      hasCover(book) &&
      isWithinAgeYears(
        book.publishedDate,
        LATEST_RELEASES_ABSOLUTE_MAX_AGE_YEARS,
        nowMs,
      ),
  );
  if (absoluteRecent.length > 0) {
    return rankNewestBooks(absoluteRecent);
  }

  // Provider newest feeds are often sparse/noisy. Prefer undated covered
  // reader-facing titles over decade-old dated leftovers that would dominate
  // a "Latest Releases" shelf.
  const undatedCoveredReader = unique.filter(
    (book) =>
      hasCover(book) &&
      isReaderFacingBook(book) &&
      parsePublishedDate(book.publishedDate) === null,
  );
  if (undatedCoveredReader.length > 0) {
    return undatedCoveredReader;
  }

  const coveredReader = unique.filter(
    (book) => hasCover(book) && isReaderFacingBook(book),
  );
  if (coveredReader.length > 0) {
    return rankNewestBooks(coveredReader);
  }

  const covered = unique.filter(hasCover);
  if (covered.length > 0) {
    return rankNewestBooks(covered);
  }

  return rankNewestBooks(unique);
}

/**
 * Filters to displayable books, dedupes, applies ranking, and truncates.
 *
 * For `newest`, Google often returns recent volumes without cover art or
 * academic catalogue rows. Prefer recent reader-facing covered books; broaden
 * carefully when the pool is thin. Never invent publication dates.
 */
export function selectDiscoveryBooks<T extends BookLike>(
  books: T[],
  options: {
    limit: number;
    ranking: 'provider' | 'newest' | 'popularity';
    sessionSeed?: string;
    rotation?: number;
    sectionId?: string;
  },
): T[] {
  if (options.ranking === 'newest') {
    const ranked = prepareNewestCandidates(books);
    const offset = discoveryRotationOffset(
      ranked.length,
      options.limit,
      options.sessionSeed,
      options.rotation,
      options.sectionId ?? 'newest',
    );
    return takeRotatedWindow(ranked, options.limit, offset);
  }

  const prepared = dedupeBooks(books.filter(isDisplayableBook));
  const ranked =
    options.ranking === 'popularity'
      ? rankPopularBooks(prepared)
      : prepared;
  const offset = discoveryRotationOffset(
    ranked.length,
    options.limit,
    options.sessionSeed,
    options.rotation,
    options.sectionId ?? options.ranking,
  );
  return takeRotatedWindow(ranked, options.limit, offset);
}

/**
 * Removes books from later sections when they already appeared earlier
 * (Latest Releases → Popular Books → genre shelves), or when the volume was
 * recently shown to this browsing session.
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

export function rememberVolumeIds(
  seen: Set<string>,
  volumeIds: readonly string[],
): void {
  for (const volumeId of volumeIds) {
    const trimmed = volumeId.trim();
    if (trimmed) {
      seen.add(`vol:${trimmed}`);
    }
  }
}

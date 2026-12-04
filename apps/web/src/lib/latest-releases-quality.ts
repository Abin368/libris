import type { ProviderBook } from '@/lib/types';

/** Prefer Latest Releases published within this many years when possible. */
export const LATEST_RELEASES_PREFERRED_MAX_AGE_YEARS = 3;
export const LATEST_RELEASES_ABSOLUTE_MAX_AGE_YEARS = 7;

const READER_FACING_GENRE_HINTS = [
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

/**
 * Parses Google `publishedDate` values. Returns null when missing/unusable —
 * never invent dates for UI or ranking.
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
 * Display-ready publication label when the provider date is reliable.
 * Year-only and year-month are shown as-is; full dates collapse to YYYY-MM.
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

function hasTitleAndAuthor(book: ProviderBook): boolean {
  return (
    book.title.trim().length > 0 &&
    book.authors.some((author) => author.trim().length > 0)
  );
}

function hasCover(book: ProviderBook): boolean {
  return (
    typeof book.coverImageUrl === 'string' &&
    book.coverImageUrl.trim().length > 0
  );
}

function categoriesText(book: ProviderBook): string {
  return book.categories.join(' ').toLowerCase();
}

export function isReaderFacingBook(book: ProviderBook): boolean {
  const haystack = `${categoriesText(book)} ${book.title}`.toLowerCase();
  return READER_FACING_GENRE_HINTS.some((hint) => haystack.includes(hint));
}

export function isCatalogueOrAcademicRecord(book: ProviderBook): boolean {
  if (CATALOGUE_OR_ACADEMIC_TITLE.test(book.title.trim())) {
    return true;
  }
  const categories = categoriesText(book);
  if (categories && CATALOGUE_OR_ACADEMIC_CATEGORY.test(categories)) {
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
    return true;
  }
  return ageMs <= maxAgeYears * 365.25 * 24 * 60 * 60 * 1000;
}

function softIdentityKeys(book: ProviderBook): string[] {
  const keys = [`vol:${book.providerVolumeId}`];
  const isbn13 = book.isbn13?.replace(/[\s-]/g, '').toLowerCase();
  if (isbn13) {
    keys.push(`isbn13:${isbn13}`);
  }
  const isbn10 = book.isbn10?.replace(/[\s-]/g, '').toLowerCase();
  if (isbn10) {
    keys.push(`isbn10:${isbn10}`);
  }
  const title = book.title.trim().toLowerCase();
  const author = book.authors
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .join('|');
  if (title && author) {
    keys.push(`ta:${title}::${author}`);
  }
  return keys;
}

export function dedupeLatestReleaseBooks(books: ProviderBook[]): ProviderBook[] {
  const seen = new Set<string>();
  const result: ProviderBook[] = [];
  for (const book of books) {
    const keys = softIdentityKeys(book);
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

function rankByPublishedDateDesc(books: ProviderBook[]): ProviderBook[] {
  const dated: ProviderBook[] = [];
  const undated: ProviderBook[] = [];
  for (const book of books) {
    if (parsePublishedDate(book.publishedDate) === null) {
      undated.push(book);
    } else {
      dated.push(book);
    }
  }
  dated.sort((a, b) => {
    const dateA = parsePublishedDate(a.publishedDate) ?? 0;
    const dateB = parsePublishedDate(b.publishedDate) ?? 0;
    return dateB - dateA;
  });
  return [...dated, ...undated];
}

/**
 * Client-side Latest Releases quality pass for View More pagination.
 * Mirrors book-catalog newest ranking: prefer recent reader-facing covers,
 * broaden carefully, never invent publication dates.
 *
 * Limitation: Google Books is not a complete global new-release feed; this
 * only ranks/filters the provider page windows we already fetched.
 */
export function filterAndRankLatestReleases(
  books: ProviderBook[],
  nowMs = Date.now(),
): ProviderBook[] {
  const unique = dedupeLatestReleaseBooks(
    books
      .filter(hasTitleAndAuthor)
      .filter((book) => !isCatalogueOrAcademicRecord(book)),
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
    return rankByPublishedDateDesc(preferred);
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
    return rankByPublishedDateDesc(recentCovered);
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
    return rankByPublishedDateDesc(absoluteRecent);
  }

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
    return rankByPublishedDateDesc(coveredReader);
  }

  const covered = unique.filter(hasCover);
  if (covered.length > 0) {
    return rankByPublishedDateDesc(covered);
  }

  return rankByPublishedDateDesc(unique);
}

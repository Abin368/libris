import { GoogleBooksError } from './google-books.errors.js';
import type {
  GoogleBooksVolume,
  NormalizedGoogleBook,
} from './google-books.types.js';

/** Strip spaces and hyphens; import-time validation of ISBN shape comes later. */
export function normalizeIsbn(value: string): string {
  return value.replace(/[\s-]/g, '');
}

/**
 * Preferred zoom when search/list only returns soft thumbnails (zoom 1 / 5).
 * Google search payloads rarely include medium/large imageLinks, so listing
 * cards would otherwise stay ~128px and look soft on retina. zoom=2 is typically
 * ~300–400px — sharp enough for cards. The web BookCover still falls back to
 * zoom=1 when a higher zoom returns a horizontal placeholder strip.
 */
const PREFERRED_LIST_COVER_ZOOM = '2';

/** Soft list/search zooms Google commonly returns; bump these to preferred. */
const SMALL_COVER_ZOOMS = new Set(['1', '5']);

/** Larger zooms from explicit imageLinks (small/medium/large); leave alone. */
const PRESERVED_COVER_ZOOMS = new Set(['2', '3', '4', '6']);

/**
 * Prefer HTTPS cover URLs. Google often returns `http://books.google.com/...`;
 * upgrading the scheme avoids mixed-content issues when the catalog is served
 * over HTTPS. Non-http(s) schemes are rejected.
 */
export function preferHttpsCoverUrl(url: string | undefined): string | null {
  if (typeof url !== 'string') {
    return null;
  }
  const trimmed = url.trim();
  if (!trimmed) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
      return parsed.toString();
    }
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isGoogleBooksImageHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'books.google.com' ||
    host.endsWith('.books.google.com') ||
    host === 'books.googleusercontent.com' ||
    host.endsWith('.books.googleusercontent.com')
  );
}

/**
 * True for Google Books front-cover image endpoints (content API / gbs_api
 * style). Plain paths like `/cover.jpg` are left alone.
 */
function isGoogleBooksCoverImageUrl(parsed: URL): boolean {
  if (!isGoogleBooksImageHost(parsed.hostname)) {
    return false;
  }
  const path = parsed.pathname.toLowerCase();
  if (path.includes('/books/content')) {
    return true;
  }
  return (
    parsed.searchParams.get('printsec') === 'frontcover' ||
    parsed.searchParams.get('img') === '1'
  );
}

/**
 * Normalize soft Google Books cover URLs for UI use:
 * - force https-safe callers already ran preferHttpsCoverUrl
 * - map tiny zooms (1 / 5 / missing) to zoom=2 for listing clarity
 * - strip edge=curl (decorative curl that crops useful cover area)
 * - leave explicit larger imageLinks zooms (2–6, 0) and other hosts alone
 *
 * Higher zooms can return a ~575×92 title strip for some volumes; the web
 * BookCover detects that and retries zoom=1.
 */
export function upgradeGoogleBooksCoverZoom(url: string): string {
  try {
    const parsed = new URL(url);
    if (!isGoogleBooksCoverImageUrl(parsed)) {
      return url;
    }

    let changed = false;
    if (parsed.searchParams.has('edge')) {
      parsed.searchParams.delete('edge');
      changed = true;
    }

    const zoom = parsed.searchParams.get('zoom');
    if (zoom === null || SMALL_COVER_ZOOMS.has(zoom)) {
      if (zoom !== PREFERRED_LIST_COVER_ZOOM) {
        parsed.searchParams.set('zoom', PREFERRED_LIST_COVER_ZOOM);
        changed = true;
      }
      return changed ? parsed.toString() : url;
    }
    if (PRESERVED_COVER_ZOOMS.has(zoom) || zoom === '0') {
      return changed ? parsed.toString() : url;
    }
    // Unknown zoom values: leave zoom as returned by Google.
    return changed ? parsed.toString() : url;
  } catch {
    return url;
  }
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === 'string');
}

function optionalString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function optionalPageCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const pages = Math.trunc(value);
  return pages > 0 ? pages : null;
}

/** Google Books averageRating is typically 1–5; reject out-of-range values. */
function sanitizeAverageRating(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  if (value < 0 || value > 5) {
    return null;
  }
  return Math.round(value * 10) / 10;
}

function sanitizeRatingsCount(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  const count = Math.trunc(value);
  return count > 0 ? count : null;
}

function pickIsbns(
  identifiers: unknown,
): { isbn10: string | null; isbn13: string | null } {
  let isbn10: string | null = null;
  let isbn13: string | null = null;

  if (!Array.isArray(identifiers)) {
    return { isbn10, isbn13 };
  }

  for (const entry of identifiers) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const type = (entry as { type?: unknown }).type;
    const identifier = (entry as { identifier?: unknown }).identifier;
    if (typeof type !== 'string' || typeof identifier !== 'string') {
      continue;
    }
    const normalized = normalizeIsbn(identifier);
    if (!normalized) {
      continue;
    }
    if (type === 'ISBN_10' && !isbn10) {
      isbn10 = normalized;
    } else if (type === 'ISBN_13' && !isbn13) {
      isbn13 = normalized;
    }
  }

  return { isbn10, isbn13 };
}

function pickCoverImageUrl(imageLinks: unknown): string | null {
  if (!imageLinks || typeof imageLinks !== 'object') {
    return null;
  }
  const links = imageLinks as Record<string, unknown>;
  // Prefer larger images when Google supplies them; fall back to thumbnails.
  const candidates = [
    links.extraLarge,
    links.large,
    links.medium,
    links.small,
    links.thumbnail,
    links.smallThumbnail,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string') {
      const httpsUrl = preferHttpsCoverUrl(candidate);
      if (httpsUrl) {
        return upgradeGoogleBooksCoverZoom(httpsUrl);
      }
    }
  }
  return null;
}

/**
 * Maps one Google Books volume into the catalog's normalized shape. Returns
 * null when the volume has no usable id (cannot be imported or keyed later).
 */
export function mapGoogleVolume(
  volume: GoogleBooksVolume | null | undefined,
): NormalizedGoogleBook | null {
  if (!volume || typeof volume !== 'object') {
    return null;
  }

  const providerVolumeId =
    typeof volume.id === 'string' ? volume.id.trim() : '';
  if (!providerVolumeId) {
    return null;
  }

  const info =
    volume.volumeInfo && typeof volume.volumeInfo === 'object'
      ? volume.volumeInfo
      : {};

  const title =
    typeof info.title === 'string' && info.title.trim().length > 0
      ? info.title.trim()
      : '';

  const { isbn10, isbn13 } = pickIsbns(info.industryIdentifiers);

  return {
    providerVolumeId,
    title,
    authors: asStringArray(info.authors),
    description: optionalString(info.description),
    publisher: optionalString(info.publisher),
    publishedDate: optionalString(info.publishedDate),
    pageCount: optionalPageCount(info.pageCount),
    categories: asStringArray(info.categories),
    language: optionalString(info.language),
    coverImageUrl: pickCoverImageUrl(info.imageLinks),
    isbn10,
    isbn13,
    averageRating: sanitizeAverageRating(info.averageRating),
    ratingsCount: sanitizeRatingsCount(info.ratingsCount),
  };
}

/**
 * Maps a single-volume response. Throws a safe provider error when the payload
 * cannot yield a usable book (callers must not see raw provider bodies).
 */
export function mapGoogleVolumeOrThrow(
  volume: GoogleBooksVolume | null | undefined,
): NormalizedGoogleBook {
  const mapped = mapGoogleVolume(volume);
  if (!mapped) {
    throw new GoogleBooksError('UNEXPECTED_RESPONSE');
  }
  return mapped;
}

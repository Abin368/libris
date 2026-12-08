import { BadRequestException } from '@nestjs/common';

const MAX_LENGTH = 2048;

const IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.avif',
  '.bmp',
  '.svg',
]);

const TRUSTED_IMAGE_HOSTS = new Set([
  'books.google.com',
  'books.googleusercontent.com',
  'googleusercontent.com',
]);

const PRIVATE_IPV4 =
  /^(?:10\.|127\.|169\.254\.|192\.168\.|172\.(?:1[6-9]|2\d|3[0-1])\.)/;

/**
 * Public cover is override when set, otherwise the provider URL.
 */
export function effectiveCoverImageUrl(
  providerUrl: string | null | undefined,
  overrideUrl: string | null | undefined,
): string | null {
  return overrideUrl ?? providerUrl ?? null;
}

/**
 * Appends a cache-busting query param to an admin override URL so browsers/CDNs
 * do not keep serving a previous image at the same path. Never used for raw
 * provider covers.
 */
export function withCoverOverrideCacheBust(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set('librisCover', Date.now().toString(36));
  const next = parsed.toString();
  if (next.length > MAX_LENGTH) {
    return url;
  }
  return next;
}

/**
 * Validates and normalizes a cover image URL for storage. Rejects credentials,
 * non-http(s) schemes, localhost/private hosts, and vague non-image URLs.
 */
export function assertCoverImageUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_LENGTH) {
    throw new BadRequestException('Invalid cover image URL');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new BadRequestException('Invalid cover image URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BadRequestException('Invalid cover image URL');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw new BadRequestException('Invalid cover image URL');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === '' ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '::1' ||
    host === '[::1]' ||
    host === '0.0.0.0' ||
    PRIVATE_IPV4.test(host)
  ) {
    throw new BadRequestException('Invalid cover image URL');
  }

  if (!looksLikeImageUrl(parsed)) {
    throw new BadRequestException('Invalid cover image URL');
  }

  // Prefer https when the input was http on a trusted host; otherwise keep as-is.
  if (parsed.protocol === 'http:') {
    parsed.protocol = 'https:';
  }
  const normalized = parsed.toString();
  if (normalized.length > MAX_LENGTH) {
    throw new BadRequestException('Invalid cover image URL');
  }
  return normalized;
}

function looksLikeImageUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.toLowerCase();

  if (hasImageExtension(path)) {
    return true;
  }

  if (
    TRUSTED_IMAGE_HOSTS.has(host) ||
    [...TRUSTED_IMAGE_HOSTS].some((trusted) => host.endsWith(`.${trusted}`))
  ) {
    return true;
  }

  // Common image CDN markers in the path.
  if (
    /(?:^|\/)(?:images?|covers?|thumbs?|thumbnails?|media)(?:\/|$)/i.test(
      path,
    ) ||
    /[?&](?:img|image|cover)=/i.test(parsed.search)
  ) {
    return true;
  }

  // Clearly an HTML document path without image markers.
  if (/\.(?:html?|php|aspx?|jsp)$/i.test(path) || path.endsWith('/')) {
    return false;
  }

  return false;
}

function hasImageExtension(path: string): boolean {
  const lastSegment = path.split('/').pop() ?? '';
  const dot = lastSegment.lastIndexOf('.');
  if (dot < 0) {
    return false;
  }
  return IMAGE_EXTENSIONS.has(lastSegment.slice(dot));
}

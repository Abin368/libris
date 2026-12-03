/** Portrait covers are taller than wide; Google placeholder strips are ~575×92. */
const MIN_PORTRAIT_ASPECT = 1.2;

/**
 * True when the loaded bitmap looks like a usable book cover (portrait-ish),
 * not a horizontal Google Books title strip / blank band.
 */
export function isUsableCoverAspect(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) {
    return false;
  }
  if (width <= 0 || height <= 0) {
    return false;
  }
  return height / width >= MIN_PORTRAIT_ASPECT;
}

function isGoogleBooksCoverHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === 'books.google.com' ||
    host.endsWith('.books.google.com') ||
    host === 'books.googleusercontent.com' ||
    host.endsWith('.books.googleusercontent.com')
  );
}

function isGoogleBooksCoverImageUrl(parsed: URL): boolean {
  if (!isGoogleBooksCoverHost(parsed.hostname)) {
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
 * When a sharpened Google cover loads as a thin strip, retry the same volume
 * at zoom=1 (the size Google's search thumbnails use). Returns null when the
 * URL is not a Google cover endpoint or is already zoom=1.
 */
export function googleBooksSafeCoverUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!isGoogleBooksCoverImageUrl(parsed)) {
      return null;
    }
    const zoom = parsed.searchParams.get('zoom');
    if (zoom === '1') {
      return null;
    }
    parsed.searchParams.set('zoom', '1');
    parsed.searchParams.delete('edge');
    return parsed.toString();
  } catch {
    return null;
  }
}

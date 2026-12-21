/**
 * Rules that stop every small page update from becoming a feed item.
 *
 * - One coalescing scope per (reader, book), whether or not the event carries
 *   a library entry id, so equivalent events always share a lock and a row.
 * - Within the window of the latest progress activity, the newest event wins
 *   and refreshes that activity in place, including a corrected lower page.
 * - After the window, a new activity needs a meaningful jump in pages; a
 *   lower page corrects the latest activity in place; smaller forward moves
 *   only record the event time.
 * - Events at or before the last applied event time are ignored, which makes
 *   the outcome independent of delivery order and safe under redelivery.
 */
export const PROGRESS_COALESCE_WINDOW_MS = 6 * 60 * 60 * 1000;
export const MIN_PROGRESS_PAGES = 10;
export const MIN_PROGRESS_FRACTION = 0.05;

/** Metadata key holding the time of the last progress event applied to an activity. */
export const PROGRESS_EVENT_AT_KEY = 'progressEventAt';

/**
 * `touch` records the event time without changing the displayed progress, so
 * a late, older event cannot later be mistaken for the newest one.
 */
export type ProgressDecision = 'insert' | 'update' | 'touch' | 'skip';

export interface LatestProgressActivity {
  readonly currentPage: number | null;
  /** When the activity was created (start of its burst). */
  readonly occurredAt: Date;
  /** Time of the newest event applied to it; defaults to `occurredAt`. */
  readonly lastEventAt: Date;
}

export interface ProgressEventInput {
  readonly currentPage: unknown;
  readonly totalPages: unknown;
  readonly occurredAt: Date;
}

export function decideProgressActivity(
  event: ProgressEventInput,
  latest: LatestProgressActivity | null,
): ProgressDecision {
  const page = event.currentPage;
  if (typeof page !== 'number' || !Number.isFinite(page) || page <= 0) {
    return 'skip';
  }
  if (latest === null) {
    return 'insert';
  }
  const eventAt = event.occurredAt.getTime();
  if (eventAt <= latest.lastEventAt.getTime()) {
    return 'skip';
  }
  const previousPage = latest.currentPage ?? 0;
  if (eventAt - latest.occurredAt.getTime() < PROGRESS_COALESCE_WINDOW_MS) {
    return 'update';
  }
  if (page - previousPage >= progressThreshold(event.totalPages)) {
    return 'insert';
  }
  return page < previousPage ? 'update' : 'touch';
}

export function progressThreshold(totalPages: unknown): number {
  const fractionPages =
    typeof totalPages === 'number' && Number.isFinite(totalPages) && totalPages > 0
      ? Math.ceil(totalPages * MIN_PROGRESS_FRACTION)
      : 0;
  return Math.max(MIN_PROGRESS_PAGES, fractionPages);
}

/** Reads the last applied event time from activity metadata. */
export function lastProgressEventAt(
  metadata: unknown,
  fallback: Date,
): Date {
  if (typeof metadata !== 'object' || metadata === null || Array.isArray(metadata)) {
    return fallback;
  }
  const raw = (metadata as Record<string, unknown>)[PROGRESS_EVENT_AT_KEY];
  if (typeof raw !== 'string') {
    return fallback;
  }
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

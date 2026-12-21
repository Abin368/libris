import {
  MIN_PROGRESS_PAGES,
  PROGRESS_COALESCE_WINDOW_MS,
  PROGRESS_EVENT_AT_KEY,
  decideProgressActivity,
  lastProgressEventAt,
  progressThreshold,
  type LatestProgressActivity,
} from './progress-coalescing.js';

const T0 = new Date('2026-01-01T00:00:00.000Z');
const at = (ms: number) => new Date(T0.getTime() + ms);
const latest = (
  currentPage: number,
  lastEventAt: Date = T0,
): LatestProgressActivity => ({ currentPage, occurredAt: T0, lastEventAt });

describe('decideProgressActivity', () => {
  it('inserts the first progress activity for a reader and book', () => {
    expect(
      decideProgressActivity(
        { currentPage: 12, totalPages: 300, occurredAt: T0 },
        null,
      ),
    ).toBe('insert');
  });

  it.each([0, -5, Number.NaN, '12', undefined])(
    'skips an invalid page %s',
    (currentPage) => {
      expect(
        decideProgressActivity(
          { currentPage, totalPages: 300, occurredAt: T0 },
          null,
        ),
      ).toBe('skip');
    },
  );

  it('moves the recent activity forward within the window', () => {
    expect(
      decideProgressActivity(
        { currentPage: 30, totalPages: 300, occurredAt: at(60_000) },
        latest(20),
      ),
    ).toBe('update');
  });

  it('applies a newer corrected (lower) page within the window', () => {
    expect(
      decideProgressActivity(
        { currentPage: 15, totalPages: 300, occurredAt: at(60_000) },
        latest(20),
      ),
    ).toBe('update');
  });

  it('applies a corrected lower page after the window to the latest activity', () => {
    expect(
      decideProgressActivity(
        {
          currentPage: 15,
          totalPages: 300,
          occurredAt: at(PROGRESS_COALESCE_WINDOW_MS + 1),
        },
        latest(20),
      ),
    ).toBe('update');
  });

  it('skips a duplicate delivery of the last applied event', () => {
    expect(
      decideProgressActivity(
        { currentPage: 20, totalPages: 300, occurredAt: T0 },
        latest(20),
      ),
    ).toBe('skip');
  });

  it('skips an out-of-order event older than the last applied one', () => {
    expect(
      decideProgressActivity(
        { currentPage: 18, totalPages: 300, occurredAt: at(30_000) },
        latest(25, at(60_000)),
      ),
    ).toBe('skip');
  });

  it('skips events older than the current activity', () => {
    expect(
      decideProgressActivity(
        { currentPage: 99, totalPages: 300, occurredAt: at(-1) },
        latest(20),
      ),
    ).toBe('skip');
  });

  it('requires a meaningful jump after the window and records smaller moves', () => {
    const later = at(PROGRESS_COALESCE_WINDOW_MS);
    expect(
      decideProgressActivity(
        { currentPage: 20 + 14, totalPages: 300, occurredAt: later },
        latest(20),
      ),
    ).toBe('touch');
    expect(
      decideProgressActivity(
        { currentPage: 20 + 15, totalPages: 300, occurredAt: later },
        latest(20),
      ),
    ).toBe('insert');
  });

  it('is order independent for a burst delivered in any order', () => {
    const events = [10, 20, 30, 40, 50].map((page, i) => ({
      currentPage: page,
      totalPages: 300,
      occurredAt: at(i * 1000),
    }));
    for (const order of [
      [0, 1, 2, 3, 4],
      [4, 3, 2, 1, 0],
      [2, 0, 4, 1, 3],
    ]) {
      const box: { state: LatestProgressActivity | null } = { state: null };
      for (const index of [...order, order[0]!]) {
        const event = events[index]!;
        const decision = decideProgressActivity(event, box.state);
        if (decision === 'insert') {
          box.state = {
            currentPage: event.currentPage,
            occurredAt: event.occurredAt,
            lastEventAt: event.occurredAt,
          };
        } else if (decision === 'update' && box.state !== null) {
          box.state = {
            ...box.state,
            currentPage: event.currentPage,
            lastEventAt: event.occurredAt,
          };
        }
      }
      expect(box.state?.currentPage).toBe(50);
    }
  });

  it('uses a page floor for short or unknown-length books', () => {
    expect(progressThreshold(null)).toBe(MIN_PROGRESS_PAGES);
    expect(progressThreshold(80)).toBe(MIN_PROGRESS_PAGES);
    expect(progressThreshold(1000)).toBe(50);
  });
});

describe('lastProgressEventAt', () => {
  it('reads the recorded event time and falls back for legacy rows', () => {
    const recorded = at(5000);
    expect(
      lastProgressEventAt({ [PROGRESS_EVENT_AT_KEY]: recorded.toISOString() }, T0),
    ).toEqual(recorded);
    expect(lastProgressEventAt({ currentPage: 3 }, T0)).toEqual(T0);
    expect(lastProgressEventAt({ [PROGRESS_EVENT_AT_KEY]: 'bad' }, T0)).toEqual(T0);
    expect(lastProgressEventAt(null, T0)).toEqual(T0);
  });
});

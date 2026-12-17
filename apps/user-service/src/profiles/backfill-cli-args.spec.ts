import { describe, expect, it } from 'vitest';

import {
  BackfillCliArgsError,
  explainMissingConfirm,
  parseBackfillCliArgs,
} from './backfill-cli-args.js';

describe('parseBackfillCliArgs', () => {
  it('defaults to no confirm / no dry-run', () => {
    expect(parseBackfillCliArgs([])).toEqual({
      confirm: false,
      dryRun: false,
      batchSize: 100,
      help: false,
    });
  });

  it('parses confirm, dry-run, and batch-size forms', () => {
    expect(
      parseBackfillCliArgs(['--confirm', '--dry-run', '--batch-size', '25']),
    ).toEqual({
      confirm: true,
      dryRun: true,
      batchSize: 25,
      help: false,
    });
    expect(parseBackfillCliArgs(['--batch-size=50']).batchSize).toBe(50);
  });

  it('rejects invalid batch sizes', () => {
    expect(() => parseBackfillCliArgs(['--batch-size', '0'])).toThrow(
      BackfillCliArgsError,
    );
    expect(() => parseBackfillCliArgs(['--batch-size', '1001'])).toThrow(
      BackfillCliArgsError,
    );
    expect(() => parseBackfillCliArgs(['--batch-size', 'abc'])).toThrow(
      BackfillCliArgsError,
    );
    expect(() => parseBackfillCliArgs(['--batch-size'])).toThrow(
      BackfillCliArgsError,
    );
  });

  it('rejects unknown arguments', () => {
    expect(() => parseBackfillCliArgs(['--force'])).toThrow(BackfillCliArgsError);
  });

  it('explains missing confirm clearly', () => {
    const text = explainMissingConfirm('script.ts');
    expect(text).toContain('--confirm is required');
    expect(text).toContain('--dry-run');
  });
});

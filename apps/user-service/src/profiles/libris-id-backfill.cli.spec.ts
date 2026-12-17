import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module.js';
import { runLibrisIdBackfillCli } from './libris-id-backfill.cli.js';
import { LibrisIdBackfillCliModule } from './libris-id-backfill.cli.module.js';
import { LibrisIdBackfillService } from './libris-id-backfill.service.js';

describe('runLibrisIdBackfillCli', () => {
  const writeOut = vi.fn();
  const writeErr = vi.fn();
  const exit = vi.fn();
  const close = vi.fn().mockResolvedValue(undefined);
  const runBackfill = vi.fn();
  const get = vi.fn();
  const createContext = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    runBackfill.mockResolvedValue({
      scanned: 1,
      assigned: 1,
      skipped: 0,
      errors: 0,
      dryRun: false,
      failedUserIds: [],
    });
    get.mockReturnValue({ runBackfill } as unknown as LibrisIdBackfillService);
    createContext.mockResolvedValue({ get, close });
  });

  it('exits without Nest bootstrap when --confirm is missing', async () => {
    const code = await runLibrisIdBackfillCli([], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(1);
    expect(createContext).not.toHaveBeenCalled();
    expect(writeErr.mock.calls[0]?.[0]).toContain('--confirm is required');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('runs dry-run without --confirm and without writes implied by the flag', async () => {
    runBackfill.mockResolvedValue({
      scanned: 2,
      assigned: 2,
      skipped: 0,
      errors: 0,
      dryRun: true,
      failedUserIds: [],
    });

    const code = await runLibrisIdBackfillCli(
      ['--dry-run', '--batch-size', '10'],
      {
        createContext,
        exit,
        writeOut,
        writeErr,
      },
    );

    expect(code).toBe(0);
    expect(runBackfill).toHaveBeenCalledWith({
      batchSize: 10,
      dryRun: true,
    });
    expect(writeOut).toHaveBeenCalledWith(
      expect.stringContaining('"dryRun":true'),
    );
  });

  it('runs writes only with --confirm', async () => {
    const code = await runLibrisIdBackfillCli(['--confirm'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(0);
    expect(runBackfill).toHaveBeenCalledWith({
      batchSize: 100,
      dryRun: false,
    });
  });

  it('rejects invalid batch size before connecting', async () => {
    const code = await runLibrisIdBackfillCli(
      ['--confirm', '--batch-size', '0'],
      {
        createContext,
        exit,
        writeOut,
        writeErr,
      },
    );

    expect(code).toBe(1);
    expect(createContext).not.toHaveBeenCalled();
  });

  it('reports failed user ids without other personal data', async () => {
    runBackfill.mockResolvedValue({
      scanned: 1,
      assigned: 0,
      skipped: 0,
      errors: 1,
      dryRun: false,
      failedUserIds: ['0192f5a0-0000-7000-8000-000000000001'],
    });

    const code = await runLibrisIdBackfillCli(['--confirm'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(2);
    expect(writeErr.mock.calls.at(-1)?.[0]).toContain(
      'failedUserIds=0192f5a0-0000-7000-8000-000000000001',
    );
    expect(JSON.stringify(writeErr.mock.calls)).not.toMatch(/@/);
  });

  it('bootstraps the dedicated CLI module instead of AppModule', async () => {
    await runLibrisIdBackfillCli(['--dry-run'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(createContext).toHaveBeenCalledWith(
      LibrisIdBackfillCliModule,
      expect.objectContaining({ logger: ['error', 'warn', 'log'] }),
    );
    expect(createContext.mock.calls[0]?.[0]).not.toBe(AppModule);
  });

  it('does not bootstrap Nest for --help', async () => {
    const code = await runLibrisIdBackfillCli(['--help'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(0);
    expect(createContext).not.toHaveBeenCalled();
    expect(writeOut.mock.calls[0]?.[0]).toContain('--dry-run');
  });
});

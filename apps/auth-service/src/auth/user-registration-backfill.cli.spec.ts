import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module.js';
import { runUserRegistrationBackfillCli } from './user-registration-backfill.cli.js';
import { UserRegistrationBackfillCliModule } from './user-registration-backfill.cli.module.js';
import { UserRegistrationBackfillService } from './user-registration-backfill.service.js';

describe('runUserRegistrationBackfillCli', () => {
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
      processed: 1,
      enqueued: 1,
      errors: 0,
      dryRun: false,
      failedUserIds: [],
    });
    get.mockReturnValue({
      runBackfill,
    } as unknown as UserRegistrationBackfillService);
    createContext.mockResolvedValue({ get, close });
  });

  it('exits without Nest bootstrap when --confirm is missing', async () => {
    const code = await runUserRegistrationBackfillCli([], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(1);
    expect(createContext).not.toHaveBeenCalled();
    expect(writeErr.mock.calls[0]?.[0]).toContain('--confirm is required');
  });

  it('supports dry-run without --confirm', async () => {
    runBackfill.mockResolvedValue({
      processed: 3,
      enqueued: 3,
      errors: 0,
      dryRun: true,
      failedUserIds: [],
    });

    const code = await runUserRegistrationBackfillCli(['--dry-run'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(code).toBe(0);
    expect(runBackfill).toHaveBeenCalledWith({
      batchSize: 100,
      dryRun: true,
    });
  });

  it('requires --confirm for write mode', async () => {
    const code = await runUserRegistrationBackfillCli(['--confirm'], {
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

  it('bootstraps the dedicated CLI module instead of AppModule', async () => {
    await runUserRegistrationBackfillCli(['--dry-run'], {
      createContext,
      exit,
      writeOut,
      writeErr,
    });

    expect(createContext).toHaveBeenCalledWith(
      UserRegistrationBackfillCliModule,
      expect.objectContaining({ logger: ['error', 'warn', 'log'] }),
    );
    expect(createContext.mock.calls[0]?.[0]).not.toBe(AppModule);
  });

  it('does not bootstrap Nest for --help', async () => {
    const code = await runUserRegistrationBackfillCli(['--help'], {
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

describe('auth backfill CLI args', () => {
  it('reuses the same confirm safeguard semantics', async () => {
    const { parseBackfillCliArgs, explainMissingConfirm } =
      await import('./backfill-cli-args.js');
    expect(parseBackfillCliArgs(['--confirm']).confirm).toBe(true);
    expect(explainMissingConfirm('x')).toContain('--confirm is required');
  });
});

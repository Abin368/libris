/**
 * Shared argument parsing for one-off backfill CLIs.
 * Never invoked from Nest bootstrap — only from explicit `tsx`/`node` entrypoints.
 */

export const DEFAULT_BACKFILL_BATCH_SIZE = 100;
export const MIN_BACKFILL_BATCH_SIZE = 1;
export const MAX_BACKFILL_BATCH_SIZE = 1_000;

export interface BackfillCliOptions {
  readonly confirm: boolean;
  readonly dryRun: boolean;
  readonly batchSize: number;
  readonly help: boolean;
}

export class BackfillCliArgsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackfillCliArgsError';
  }
}

/**
 * Parses argv after the node/tsx script path.
 *
 * Supported flags:
 * - `--confirm` — required for writes
 * - `--dry-run` — report counts only (no writes); does not require `--confirm`
 * - `--batch-size <n>` / `--batch-size=<n>` — positive integer in range
 * - `--help` / `-h`
 */
export function parseBackfillCliArgs(
  argv: readonly string[],
  defaults: { readonly batchSize?: number } = {},
): BackfillCliOptions {
  const defaultBatch = defaults.batchSize ?? DEFAULT_BACKFILL_BATCH_SIZE;
  let confirm = false;
  let dryRun = false;
  let help = false;
  let batchSize = defaultBatch;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--confirm') {
      confirm = true;
      continue;
    }
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    if (arg.startsWith('--batch-size=')) {
      batchSize = parseBatchSize(arg.slice('--batch-size='.length));
      continue;
    }
    if (arg === '--batch-size') {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('-')) {
        throw new BackfillCliArgsError(
          '--batch-size requires a positive integer value',
        );
      }
      batchSize = parseBatchSize(next);
      i += 1;
      continue;
    }

    throw new BackfillCliArgsError(`Unknown argument: ${arg}`);
  }

  return { confirm, dryRun, batchSize, help };
}

export function parseBatchSize(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new BackfillCliArgsError(
      `Invalid --batch-size "${raw}": must be a positive integer`,
    );
  }
  const value = Number.parseInt(raw, 10);
  if (
    !Number.isInteger(value) ||
    value < MIN_BACKFILL_BATCH_SIZE ||
    value > MAX_BACKFILL_BATCH_SIZE
  ) {
    throw new BackfillCliArgsError(
      `Invalid --batch-size ${value}: must be an integer from ${MIN_BACKFILL_BATCH_SIZE} to ${MAX_BACKFILL_BATCH_SIZE}`,
    );
  }
  return value;
}

export function formatBackfillUsage(scriptName: string): string {
  return [
    `Usage: ${scriptName} --confirm [--dry-run] [--batch-size <n>]`,
    '',
    '  --confirm       Required for any write mode. Without it the CLI exits.',
    '  --dry-run       Report how many records would be processed; no writes.',
    '                  Dry-run does not require --confirm.',
    `  --batch-size    Positive integer (${MIN_BACKFILL_BATCH_SIZE}-${MAX_BACKFILL_BATCH_SIZE}). Default ${DEFAULT_BACKFILL_BATCH_SIZE}.`,
    '  --help, -h      Show this help.',
    '',
    'This command is a manual operator tool. It is not wired into service startup.',
  ].join('\n');
}

export function explainMissingConfirm(scriptName: string): string {
  return [
    'Refusing to run: --confirm is required before any write backfill.',
    '',
    'This safeguard prevents accidental execution. To proceed:',
    `  ${scriptName} --confirm`,
    '',
    'To inspect work without writing:',
    `  ${scriptName} --dry-run`,
    '',
    formatBackfillUsage(scriptName),
  ].join('\n');
}

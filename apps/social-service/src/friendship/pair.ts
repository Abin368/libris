import type { Prisma } from '../generated/prisma/client.js';

export interface CanonicalPair {
  readonly low: string;
  readonly high: string;
}

export function canonicalPair(a: string, b: string): CanonicalPair {
  return a < b ? { low: a, high: b } : { low: b, high: a };
}

export function pairLockKey(a: string, b: string): string {
  const { low, high } = canonicalPair(a, b);
  return `${low}:${high}`;
}

/**
 * Serializes all friendship/block mutations for one user pair inside the
 * current transaction. The lock is released automatically on commit/rollback.
 *
 * Uses `$executeRaw`: `pg_advisory_xact_lock` returns `void`, which `$queryRaw`
 * cannot deserialize (Prisma `UnsupportedNativeDataType`).
 */
export async function acquirePairLock(
  tx: Prisma.TransactionClient,
  a: string,
  b: string,
): Promise<void> {
  const key = pairLockKey(a, b);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0::bigint))`;
}

export function isUniqueConstraintViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

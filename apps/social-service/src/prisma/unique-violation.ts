import { Prisma } from '../generated/prisma/client.js';

/**
 * Column or constraint names reported for a P2002 error, or `null` when the
 * error is not a unique violation.
 *
 * With the `pg` driver adapter Prisma 7 reports the constraint under
 * `meta.driverAdapterError.cause.constraint` (`{ index }` or `{ fields }`)
 * instead of the legacy `meta.target`, so both shapes are read.
 */
export function uniqueViolationTargets(error: unknown): string[] | null {
  if (
    !(error instanceof Prisma.PrismaClientKnownRequestError) ||
    error.code !== 'P2002'
  ) {
    return null;
  }
  const meta = (error.meta ?? {}) as Record<string, unknown>;
  const targets: string[] = [];

  const target = meta.target;
  if (Array.isArray(target)) {
    targets.push(...target.filter((t): t is string => typeof t === 'string'));
  } else if (typeof target === 'string') {
    targets.push(target);
  }

  const constraint = readConstraint(meta.driverAdapterError);
  if (constraint) {
    if (typeof constraint.index === 'string') {
      targets.push(constraint.index);
    }
    if (Array.isArray(constraint.fields)) {
      targets.push(
        ...constraint.fields.filter((f): f is string => typeof f === 'string'),
      );
    }
  }
  return targets;
}

/** True only when the violation names one of `names`; unnamed violations are not assumed. */
export function isUniqueViolationOn(
  error: unknown,
  names: readonly string[],
): boolean {
  const targets = uniqueViolationTargets(error);
  if (targets === null) {
    return false;
  }
  return targets.some((target) =>
    names.some((name) => target === name || target.replaceAll('"', '') === name),
  );
}

function readConstraint(
  adapterError: unknown,
): { index?: unknown; fields?: unknown } | null {
  if (typeof adapterError !== 'object' || adapterError === null) {
    return null;
  }
  const cause = (adapterError as { cause?: unknown }).cause;
  if (typeof cause !== 'object' || cause === null) {
    return null;
  }
  const constraint = (cause as { constraint?: unknown }).constraint;
  if (typeof constraint !== 'object' || constraint === null) {
    return null;
  }
  return constraint as { index?: unknown; fields?: unknown };
}

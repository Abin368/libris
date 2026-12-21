import { Prisma } from '../generated/prisma/client.js';
import { isUniqueViolationOn, uniqueViolationTargets } from './unique-violation.js';

function p2002(meta: Record<string, unknown> | undefined) {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
    meta,
  });
}

describe('unique violation detection', () => {
  it('reads the legacy meta.target array', () => {
    expect(
      isUniqueViolationOn(p2002({ target: ['event_id'] }), ['event_id']),
    ).toBe(true);
  });

  it('reads the pg driver adapter constraint index', () => {
    const error = p2002({
      modelName: 'Activity',
      driverAdapterError: {
        cause: {
          kind: 'UniqueConstraintViolation',
          constraint: { index: 'activities_event_id_key' },
        },
      },
    });
    expect(uniqueViolationTargets(error)).toEqual(['activities_event_id_key']);
    expect(isUniqueViolationOn(error, ['activities_event_id_key'])).toBe(true);
  });

  it('reads the pg driver adapter constraint fields', () => {
    const error = p2002({
      driverAdapterError: { cause: { constraint: { fields: ['event_id'] } } },
    });
    expect(isUniqueViolationOn(error, ['event_id'])).toBe(true);
  });

  it('does not treat an unnamed or different violation as a match', () => {
    expect(isUniqueViolationOn(p2002(undefined), ['event_id'])).toBe(false);
    expect(
      isUniqueViolationOn(p2002({ target: ['activity_id', 'user_id'] }), [
        'event_id',
      ]),
    ).toBe(false);
  });

  it('ignores errors that are not P2002', () => {
    const other = new Prisma.PrismaClientKnownRequestError('fk', {
      code: 'P2003',
      clientVersion: 'test',
      meta: { target: ['event_id'] },
    });
    expect(uniqueViolationTargets(other)).toBeNull();
    expect(uniqueViolationTargets(new Error('x'))).toBeNull();
  });
});

import type { Prisma } from '../generated/prisma/client.js';
import { acquirePairLock, canonicalPair, pairLockKey } from './pair.js';

describe('canonicalPair', () => {
  it('orders UUIDs lexicographically', () => {
    const a = '0192f5a0-0000-7000-8000-000000000001';
    const b = '0192f5a0-0000-7000-8000-000000000002';
    expect(canonicalPair(a, b)).toEqual({ low: a, high: b });
    expect(canonicalPair(b, a)).toEqual({ low: a, high: b });
    expect(pairLockKey(b, a)).toBe(`${a}:${b}`);
  });
});

describe('acquirePairLock', () => {
  const a = '0192f5a0-0000-7000-8000-000000000001';
  const b = '0192f5a0-0000-7000-8000-000000000002';

  it('takes the advisory lock via $executeRaw, never $queryRaw', async () => {
    const tx = {
      $executeRaw: vi.fn().mockResolvedValue(1),
      $queryRaw: vi.fn(),
    };

    await acquirePairLock(tx as unknown as Prisma.TransactionClient, b, a);

    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, key] = tx.$executeRaw.mock.calls[0] as [
      TemplateStringsArray,
      string,
    ];
    expect(strings.join('?')).toContain('pg_advisory_xact_lock');
    expect(key).toBe(`${a}:${b}`);
  });
});

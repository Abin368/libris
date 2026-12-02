import { describe, expect, it, vi } from 'vitest';

vi.mock('@prisma/adapter-pg', () => ({
  PrismaPg: class {
    constructor(public readonly options: { connectionString: string }) {}
  },
}));

vi.mock('../generated/prisma/client.js', () => {
  class MockPrismaClient {
    constructor(public readonly options: unknown) {}
    $connect = vi.fn(async () => undefined);
    $disconnect = vi.fn(async () => undefined);
  }
  return { PrismaClient: MockPrismaClient };
});

import { ConfigService } from '@nestjs/config';

import { PrismaService } from './prisma.service.js';

describe('PrismaService', () => {
  it('reads READING_DATABASE_URL from config and connects on init', async () => {
    const config = {
      get: vi.fn().mockReturnValue(
        'postgresql://reading:unused@127.0.0.1:1/reading_db?schema=public',
      ),
    } as unknown as ConfigService;

    const service = new PrismaService(config);
    await service.onModuleInit();
    await service.onModuleDestroy();

    expect(config.get).toHaveBeenCalledWith('READING_DATABASE_URL', {
      infer: true,
    });
    expect(service.$connect).toHaveBeenCalledOnce();
    expect(service.$disconnect).toHaveBeenCalledOnce();
  });
});

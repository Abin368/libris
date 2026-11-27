import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

describe('PrismaModule / PrismaService', () => {
  let moduleRef: TestingModule;
  let connect: ReturnType<typeof vi.spyOn>;
  let disconnect: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    // No database needed: the real $connect/$disconnect are stubbed.
    connect = vi.spyOn(PrismaClient.prototype, '$connect').mockResolvedValue();
    disconnect = vi
      .spyOn(PrismaClient.prototype, '$disconnect')
      .mockResolvedValue();

    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
    })
      .useMocker((token) => {
        if (token === ConfigService) {
          return {
            get: () => 'postgresql://user:pass@localhost:5435/auth_db',
          };
        }
      })
      .compile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides a PrismaClient-based service', () => {
    // Not `instanceof`: Prisma's client constructor returns its own object, so
    // check the client API instead.
    const service = moduleRef.get(PrismaService);

    expect(typeof service.$connect).toBe('function');
    expect(typeof service.user.findUnique).toBe('function');
    expect(typeof service.refreshSession.create).toBe('function');
  });

  it('is a singleton', () => {
    expect(moduleRef.get(PrismaService)).toBe(moduleRef.get(PrismaService));
  });

  it('connects on init and disconnects on close', async () => {
    await moduleRef.init();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();

    await moduleRef.close();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});

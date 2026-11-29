import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

describe('PrismaModule / PrismaService', () => {
  let moduleRef: TestingModule;
  let connect: ReturnType<typeof vi.spyOn>;
  let disconnect: ReturnType<typeof vi.spyOn>;
  let requestedKeys: string[];

  beforeEach(async () => {
    requestedKeys = [];
    // No database needed: the real $connect/$disconnect are stubbed.
    connect = vi
      .spyOn(PrismaClient.prototype, '$connect')
      .mockResolvedValue(undefined);
    disconnect = vi
      .spyOn(PrismaClient.prototype, '$disconnect')
      .mockResolvedValue(undefined);

    moduleRef = await Test.createTestingModule({
      imports: [PrismaModule],
    })
      .useMocker((token) => {
        if (token === ConfigService) {
          return {
            get: (key: string) => {
              requestedKeys.push(key);
              return 'postgresql://user:pass@localhost:5435/user_db';
            },
          };
        }
      })
      .compile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides a PrismaClient-based service with the UserProfile model', () => {
    // Not `instanceof`: Prisma's client constructor returns its own object, so
    // check the client API instead.
    const service = moduleRef.get(PrismaService);

    expect(typeof service.$connect).toBe('function');
    expect(typeof service.userProfile.findUnique).toBe('function');
    expect(typeof service.userProfile.create).toBe('function');
  });

  it('reads its connection string from USER_DATABASE_URL', () => {
    moduleRef.get(PrismaService);

    expect(requestedKeys).toEqual(['USER_DATABASE_URL']);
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

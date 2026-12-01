import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient } from '../generated/prisma/client.js';
import { PrismaModule } from './prisma.module.js';
import { PrismaService } from './prisma.service.js';

const CONNECTION_URL = 'postgresql://user:pass@localhost:5435/book_db';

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
              return CONNECTION_URL;
            },
          };
        }
      })
      .compile();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('provides a PrismaClient without business models', () => {
    // Not `instanceof`: Prisma's client constructor returns its own object, so
    // check the client API instead. The foundation schema has no models.
    const service = moduleRef.get(PrismaService);

    expect(typeof service.$connect).toBe('function');
    expect(typeof service.$disconnect).toBe('function');
    expect(typeof service.$queryRaw).toBe('function');
    expect(service).not.toHaveProperty('book');
  });

  it('reads its connection string from BOOK_DATABASE_URL', () => {
    moduleRef.get(PrismaService);

    expect(requestedKeys).toEqual(['BOOK_DATABASE_URL']);
  });

  it('is a singleton', () => {
    expect(moduleRef.get(PrismaService)).toBe(moduleRef.get(PrismaService));
  });

  it('connects on init and disconnects on close without logging the URL', async () => {
    const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    await moduleRef.init();
    expect(connect).toHaveBeenCalledTimes(1);
    expect(disconnect).not.toHaveBeenCalled();

    await moduleRef.close();
    expect(disconnect).toHaveBeenCalledTimes(1);

    const logged = log.mock.calls.map((call) => String(call[0])).join('\n');
    expect(logged).toContain('Connected to the book catalog database');
    expect(logged).toContain('Disconnected from the book catalog database');
    expect(logged).not.toContain(CONNECTION_URL);
    expect(logged).not.toContain('user:pass');
  });
});

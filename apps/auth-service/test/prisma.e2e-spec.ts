import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';

// Requires the local PostgreSQL container and the init_auth_schema migration.
describe('PrismaService (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('connects to the auth_db database', async () => {
    const [row] = await prisma.$queryRaw<
      { db: string }[]
    >`SELECT current_database() AS db`;

    expect(row.db).toBe('auth_db');
  });

  it('has the initial auth schema applied', async () => {
    const [users, sessions] = await Promise.all([
      prisma.user.count(),
      prisma.refreshSession.count(),
    ]);

    expect(users).toBeGreaterThanOrEqual(0);
    expect(sessions).toBeGreaterThanOrEqual(0);
  });

  it('disconnects cleanly on close', async () => {
    const closing = Test.createTestingModule({ imports: [AppModule] })
      .compile()
      .then(async (m) => {
        await m.init();
        const service = m.get(PrismaService);
        const spy = vi.spyOn(service, '$disconnect');
        await m.close();
        return spy;
      });

    await expect(closing).resolves.toHaveBeenCalledTimes(1);
  });
});

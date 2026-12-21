import { randomUUID } from 'node:crypto';

import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './../src/app.module.js';
import { PrismaService } from './../src/prisma/prisma.service.js';
import { generateLibrisIdSuffix } from './../src/profiles/libris-id.js';

// Requires the local PostgreSQL container and the init_user_schema migration.
// Rows created here use random UUIDs and are deleted by ID afterwards; nothing
// is truncated or reset.
describe('PrismaService (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  const createdIds: string[] = [];
  const usedLibrisIds = new Set<string>();

  const newId = () => {
    const id = randomUUID();
    createdIds.push(id);
    return id;
  };

  const newLibrisId = () => {
    let suffix = generateLibrisIdSuffix();
    while (usedLibrisIds.has(suffix)) {
      suffix = generateLibrisIdSuffix();
    }
    usedLibrisIds.add(suffix);
    return suffix;
  };

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.userProfile.deleteMany({ where: { id: { in: createdIds } } });
    await moduleRef.close();
  });

  it('connects to the user_db database', async () => {
    const [row] = await prisma.$queryRaw<
      { db: string }[]
    >`SELECT current_database() AS db`;

    expect(row.db).toBe('user_db');
  });

  it('has the initial user schema applied', async () => {
    expect(await prisma.userProfile.count()).toBeGreaterThanOrEqual(0);
  });

  it('stores a profile keyed by the externally supplied user ID', async () => {
    const id = newId();
    const librisId = newLibrisId();

    const created = await prisma.userProfile.create({ data: { id, librisId } });

    expect(created).toMatchObject({
      id,
      librisId,
      displayName: null,
      bio: null,
      avatarUrl: null,
      preferredGenres: [],
    });
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);
  });

  it('rejects a second profile for the same user ID', async () => {
    const id = newId();
    await prisma.userProfile.create({ data: { id, librisId: newLibrisId() } });

    await expect(
      prisma.userProfile.create({ data: { id, librisId: newLibrisId() } }),
    ).rejects.toThrow();
  });

  it('rejects a blank displayName and over-long values', async () => {
    await expect(
      prisma.userProfile.create({
        data: { id: newId(), librisId: newLibrisId(), displayName: '   ' },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.userProfile.create({
        data: {
          id: newId(),
          librisId: newLibrisId(),
          displayName: 'a'.repeat(101),
        },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.userProfile.create({
        data: { id: newId(), librisId: newLibrisId(), bio: 'a'.repeat(501) },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.userProfile.create({
        data: {
          id: newId(),
          librisId: newLibrisId(),
          avatarUrl: 'a'.repeat(2049),
        },
      }),
    ).rejects.toThrow();
  });

  it('updates updatedAt on change', async () => {
    const id = newId();
    const created = await prisma.userProfile.create({
      data: { id, librisId: newLibrisId() },
    });
    await new Promise((resolve) => setTimeout(resolve, 10));

    const updated = await prisma.userProfile.update({
      where: { id },
      data: { displayName: 'Reader' },
    });

    expect(updated.displayName).toBe('Reader');
    expect(updated.updatedAt.getTime()).toBeGreaterThan(
      created.updatedAt.getTime(),
    );
  });
});

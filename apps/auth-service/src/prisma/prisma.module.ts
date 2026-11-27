import { Module } from '@nestjs/common';

import { PrismaService } from './prisma.service.js';

/**
 * Provides the single `PrismaService` instance. Feature modules (e.g. a future
 * Auth module) import `PrismaModule` and inject `PrismaService`; Nest keeps
 * the provider a singleton, so only one PrismaClient (and pool) exists.
 */
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}

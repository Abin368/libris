import { Module } from '@nestjs/common';

import { BookCatalogModule } from '../book-catalog/book-catalog.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { LibraryController } from './library.controller.js';
import { LibraryService } from './library.service.js';

@Module({
  imports: [PrismaModule, BookCatalogModule, OutboxWriterModule],
  controllers: [LibraryController],
  providers: [LibraryService],
})
export class LibraryModule {}

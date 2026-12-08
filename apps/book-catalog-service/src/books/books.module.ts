import { Module } from '@nestjs/common';

import { GoogleBooksModule } from '../google-books/google-books.module.js';
import { OutboxWriterModule } from '../outbox/outbox-writer.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { BooksController } from './books.controller.js';
import { BooksService } from './books.service.js';
import { DiscoveryCacheSettings } from './discovery-cache.settings.js';

@Module({
  imports: [GoogleBooksModule, PrismaModule, OutboxWriterModule],
  controllers: [BooksController],
  providers: [BooksService, DiscoveryCacheSettings],
})
export class BooksModule {}

import { Module } from '@nestjs/common';

import { BookCatalogModule } from '../book-catalog/book-catalog.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { LibraryController } from './library.controller.js';
import { LibraryService } from './library.service.js';

@Module({
  imports: [PrismaModule, BookCatalogModule],
  controllers: [LibraryController],
  providers: [LibraryService],
})
export class LibraryModule {}

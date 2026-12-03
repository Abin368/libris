import { Module } from '@nestjs/common';

import { BookCatalogClient } from './book-catalog.client.js';
import { BOOK_CATALOG_FETCH } from './book-catalog.fetch.js';
import { BookCatalogSettings } from './book-catalog.settings.js';

@Module({
  providers: [
    BookCatalogSettings,
    BookCatalogClient,
    { provide: BOOK_CATALOG_FETCH, useValue: fetch },
  ],
  exports: [BookCatalogClient],
})
export class BookCatalogModule {}

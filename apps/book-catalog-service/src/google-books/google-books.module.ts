import { Module } from '@nestjs/common';

import { GOOGLE_BOOKS_FETCH } from './google-books.fetch.js';
import { GoogleBooksService } from './google-books.service.js';
import { GoogleBooksSettings } from './google-books.settings.js';

@Module({
  providers: [
    GoogleBooksSettings,
    {
      provide: GOOGLE_BOOKS_FETCH,
      // Bound so the fetch implementation keeps the correct `this`.
      useValue: globalThis.fetch.bind(globalThis),
    },
    GoogleBooksService,
  ],
  exports: [GoogleBooksService],
})
export class GoogleBooksModule {}

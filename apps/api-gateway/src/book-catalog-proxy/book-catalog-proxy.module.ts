import { Module } from '@nestjs/common';

import { BookCatalogProxyController } from './book-catalog-proxy.controller.js';
import { BookCatalogProxyService } from './book-catalog-proxy.service.js';
import { BookCatalogProxySettings } from './book-catalog-proxy.settings.js';

@Module({
  controllers: [BookCatalogProxyController],
  providers: [BookCatalogProxySettings, BookCatalogProxyService],
})
export class BookCatalogProxyModule {}
